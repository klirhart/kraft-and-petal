-- Kraft & Petal: live chat between purchasers and shop staff, with AI fallback.
-- AI rows are inserted only by a trusted server (service role / edge function),
-- never by the browser anon/authenticated clients.

create type public.chat_conversation_status as enum ('open', 'waiting_admin', 'closed');
create type public.chat_sender_type as enum ('customer', 'admin', 'ai');

create table public.shop_chat_settings (
  id int primary key default 1 check (id = 1),
  admin_online boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);

insert into public.shop_chat_settings (id, admin_online) values (1, false);

create table public.chat_conversations (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  customer_id uuid references auth.users (id) on delete set null,
  guest_name text,
  guest_email text,
  guest_key text,
  status public.chat_conversation_status not null default 'open',
  assigned_to uuid references auth.users (id) on delete set null,
  last_message_at timestamptz not null default now(),
  unread_admin int not null default 0 check (unread_admin >= 0),
  unread_customer int not null default 0 check (unread_customer >= 0),
  order_id uuid references public.orders (id) on delete set null,
  human_requested boolean not null default false,
  ai_paused boolean not null default false,
  constraint chat_conversations_owner check (
    customer_id is not null
    or (guest_key is not null and guest_name is not null and guest_email is not null)
  )
);

create index chat_conversations_customer_idx on public.chat_conversations (customer_id);
create index chat_conversations_last_message_idx on public.chat_conversations (last_message_at desc);
create index chat_conversations_guest_key_idx on public.chat_conversations (guest_key);

create table public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  conversation_id uuid not null references public.chat_conversations (id) on delete cascade,
  sender_type public.chat_sender_type not null,
  sender_id uuid references auth.users (id) on delete set null,
  body text not null check (char_length(body) between 1 and 2000),
  read_at timestamptz,
  constraint chat_messages_ai_no_sender check (
    sender_type <> 'ai' or sender_id is null
  )
);

create index chat_messages_conversation_created_idx
  on public.chat_messages (conversation_id, created_at);

alter table public.shop_chat_settings enable row level security;
alter table public.chat_conversations enable row level security;
alter table public.chat_messages enable row level security;

-- Settings: anyone signed in may read; only operators may update.
create policy shop_chat_settings_select on public.shop_chat_settings
  for select to authenticated
  using (true);

create policy shop_chat_settings_update on public.shop_chat_settings
  for update to authenticated
  using (public.is_operator())
  with check (public.is_operator());

-- Conversations
create policy chat_conversations_select on public.chat_conversations
  for select to authenticated
  using (
    public.is_operator()
    or customer_id = (select auth.uid())
  );

create policy chat_conversations_insert_customer on public.chat_conversations
  for insert to authenticated
  with check (
    customer_id = (select auth.uid())
    and guest_key is null
  );

create policy chat_conversations_update_customer on public.chat_conversations
  for update to authenticated
  using (
    public.is_operator()
    or customer_id = (select auth.uid())
  )
  with check (
    public.is_operator()
    or customer_id = (select auth.uid())
  );

-- Messages
create policy chat_messages_select on public.chat_messages
  for select to authenticated
  using (
    public.is_operator()
    or exists (
      select 1 from public.chat_conversations c
      where c.id = conversation_id
        and c.customer_id = (select auth.uid())
    )
  );

create policy chat_messages_insert_human on public.chat_messages
  for insert to authenticated
  with check (
    sender_type in ('customer', 'admin')
    and sender_type <> 'ai'
    and (
      (sender_type = 'admin' and public.is_operator() and sender_id = (select auth.uid()))
      or (
        sender_type = 'customer'
        and sender_id = (select auth.uid())
        and exists (
          select 1 from public.chat_conversations c
          where c.id = conversation_id
            and c.customer_id = (select auth.uid())
            and c.status <> 'closed'
        )
      )
    )
  );

create policy chat_messages_update_read on public.chat_messages
  for update to authenticated
  using (
    public.is_operator()
    or exists (
      select 1 from public.chat_conversations c
      where c.id = conversation_id
        and c.customer_id = (select auth.uid())
    )
  )
  with check (
    public.is_operator()
    or exists (
      select 1 from public.chat_conversations c
      where c.id = conversation_id
        and c.customer_id = (select auth.uid())
    )
  );

grant select, update on public.shop_chat_settings to authenticated;
grant select, insert, update on public.chat_conversations to authenticated;
grant select, insert, update on public.chat_messages to authenticated;

-- Guest start / send via security definer RPCs (browser never writes AI rows).
create function public.chat_start_guest(p_name text, p_email text, p_guest_key text)
returns public.chat_conversations
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := left(btrim(p_name), 80);
  v_email text := lower(btrim(p_email));
  v_row public.chat_conversations;
begin
  if v_name = '' or position('@' in v_email) < 2 or length(btrim(p_guest_key)) < 16 then
    raise exception 'KP_INVALID' using errcode = '22023';
  end if;
  select * into v_row
  from public.chat_conversations
  where guest_key = p_guest_key
  order by created_at desc
  limit 1;
  if found and v_row.status <> 'closed' then
    return v_row;
  end if;
  insert into public.chat_conversations (guest_name, guest_email, guest_key, status)
  values (v_name, v_email, p_guest_key, 'open')
  returning * into v_row;
  return v_row;
end;
$$;

revoke all on function public.chat_start_guest(text, text, text) from public;
grant execute on function public.chat_start_guest(text, text, text) to anon, authenticated;

create function public.chat_send_guest_message(p_conversation_id uuid, p_guest_key text, p_body text)
returns public.chat_messages
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_body text := left(btrim(p_body), 2000);
  v_msg public.chat_messages;
begin
  if v_body = '' then
    raise exception 'KP_INVALID' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.chat_conversations c
    where c.id = p_conversation_id
      and c.guest_key = p_guest_key
      and c.status <> 'closed'
  ) then
    raise exception 'KP_FORBIDDEN' using errcode = '42501';
  end if;
  insert into public.chat_messages (conversation_id, sender_type, sender_id, body)
  values (p_conversation_id, 'customer', null, v_body)
  returning * into v_msg;
  update public.chat_conversations
  set last_message_at = now(),
      unread_admin = unread_admin + 1,
      status = case when human_requested then 'waiting_admin'::public.chat_conversation_status else status end
  where id = p_conversation_id;
  return v_msg;
end;
$$;

revoke all on function public.chat_send_guest_message(uuid, text, text) from public;
grant execute on function public.chat_send_guest_message(uuid, text, text) to anon, authenticated;

create function public.chat_list_guest_messages(p_conversation_id uuid, p_guest_key text)
returns setof public.chat_messages
language sql
security definer
set search_path = ''
as $$
  select m.*
  from public.chat_messages m
  join public.chat_conversations c on c.id = m.conversation_id
  where c.id = p_conversation_id
    and c.guest_key = p_guest_key
  order by m.created_at;
$$;

revoke all on function public.chat_list_guest_messages(uuid, text) from public;
grant execute on function public.chat_list_guest_messages(uuid, text) to anon, authenticated;

create function public.chat_request_human_guest(p_conversation_id uuid, p_guest_key text)
returns public.chat_conversations
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.chat_conversations;
begin
  update public.chat_conversations
  set human_requested = true,
      ai_paused = true,
      status = 'waiting_admin'
  where id = p_conversation_id
    and guest_key = p_guest_key
  returning * into v_row;
  if not found then
    raise exception 'KP_FORBIDDEN' using errcode = '42501';
  end if;
  return v_row;
end;
$$;

revoke all on function public.chat_request_human_guest(uuid, text) from public;
grant execute on function public.chat_request_human_guest(uuid, text) to anon, authenticated;

create function public.chat_mark_read_guest(p_conversation_id uuid, p_guest_key text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.chat_conversations
  set unread_customer = 0
  where id = p_conversation_id
    and guest_key = p_guest_key;
  if not found then
    raise exception 'KP_FORBIDDEN' using errcode = '42501';
  end if;
  update public.chat_messages m
  set read_at = coalesce(m.read_at, now())
  from public.chat_conversations c
  where m.conversation_id = c.id
    and c.id = p_conversation_id
    and c.guest_key = p_guest_key
    and m.sender_type <> 'customer'
    and m.read_at is null;
end;
$$;

revoke all on function public.chat_mark_read_guest(uuid, text) from public;
grant execute on function public.chat_mark_read_guest(uuid, text) to anon, authenticated;

-- Realtime (hosted Supabase only). PGlite tests have no supabase_realtime publication.
do $pub$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    execute 'alter publication supabase_realtime add table public.chat_messages';
    execute 'alter publication supabase_realtime add table public.chat_conversations';
    execute 'alter publication supabase_realtime add table public.shop_chat_settings';
  end if;
end
$pub$;
