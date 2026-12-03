# Live chat setup (Kraft & Petal)

Purchasers get a floating chat bubble. Staff reply from **Admin → Messages**. When staff are Away, outside shop hours (Tue–Sat 9–17 and Sun 10–14, Asia/Manila), or silent for a few minutes, a Vercel function may reply with Google Gemini or Groq. AI keys never reach the browser.

Sample mode (no Supabase) already includes chat and a local mock AI. Use Supabase + Vercel for real two-browser chat and live AI.

## 1. Run the SQL in Supabase

In the Supabase SQL editor, run the migration file:

`supabase/migrations/20261203000100_chat.sql`

Then enable Realtime for `chat_conversations` and `chat_messages` if the migration’s publication block was skipped (Dashboard → Database → Publications → `supabase_realtime`).

Create at least one operator account (`profiles.role = 'operator'`) for the admin inbox.

## 2. Environment variables

### Browser (Cloudflare / Vite build)

| Name | Where | Secret? |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | `.env.local` and your static host build env | No |
| `VITE_SUPABASE_ANON_KEY` | same | No |
| `VITE_AI_REPLY_URL` | same — Vercel deployment origin, no trailing slash (example `https://your-app.vercel.app`) | No |

### Vercel (server only — never `VITE_` / `NEXT_PUBLIC_`)

| Name | Purpose |
| --- | --- |
| `SUPABASE_URL` | Same project URL as the app |
| `SUPABASE_SERVICE_ROLE_KEY` | Service role key (inserts `sender_type = 'ai'` only on the server) |
| `AI_PROVIDER` | `gemini` (default) or `groq` |
| `GEMINI_API_KEY` | Google AI Studio key when `AI_PROVIDER=gemini` |
| `GROQ_API_KEY` | Groq Cloud key when `AI_PROVIDER=groq` |
| `GEMINI_MODEL` | Optional, default `gemini-2.0-flash` |
| `GROQ_MODEL` | Optional, default `llama-3.1-8b-instant` |
| `AI_FALLBACK_MINUTES` | Optional, default `3` |
| `AI_RATE_LIMIT_PER_USER` | Optional, default `10` requests / minute |
| `AI_RATE_LIMIT_PER_IP` | Optional, default `30` requests / minute |

Editable FAQ copy for the assistant lives in `src/content/chat-faqs.ts` (keep the same answers in sync in `api/ai-reply.ts` if you change them).

## 3. Deploy

Click-by-click Vercel steps: [vercel-deploy.md](./vercel-deploy.md).

1. Commit and push this branch.
2. Deploy the shop static build as you already do (Cloudflare Workers / Pages), **or** host the whole shop on Vercel.
3. Import the Git repo into Vercel. It will pick up `api/ai-reply.ts` and the Vite `dist` build via `vercel.json`.
4. Add the Vercel env vars above (plus `SHOP_ORIGIN` for CORS when the shop stays on Cloudflare) → Redeploy.
5. If the shop stays on Cloudflare, set `VITE_AI_REPLY_URL` on that build to the Vercel origin → Rebuild the shop.
6. Confirm `POST https://<vercel-origin>/api/ai-reply` is reachable (it should reject missing auth with 401, not 404).

## 4. Free-tier limits (approximate)

| Service | Free-tier notes |
| --- | --- |
| **Supabase** | Free project: limited database size, ~500 MB file storage, Auth, and Realtime with fair-use caps. Pause after inactivity on free projects. |
| **Vercel** | Hobby: serverless function invocations and execution-time limits; fine for low chat volume. |
| **Google Gemini** | Free tier via AI Studio with daily request caps (varies by model; Flash models are the usual free choice). |
| **Groq** | Free tier with rate limits (tokens/minute and requests/day); good for short chat replies. |
| **Cloudflare Workers** | Free tier for static assets / Workers requests for the shop front end. |

Always check each provider’s current pricing page before launch.

## 5. Two-browser test plan

### With Supabase (recommended)

1. Browser A: open the shop, sign in as a **customer** (or start a guest chat with name + email).
2. Browser B: sign in as an **operator**, open **Admin → Messages**, set availability to **Online**.
3. In A, send “What are your hours?” — B should see the thread (sound/notification if permitted). Reply from B.
4. In B, set **Away**. In A, send another question — after a short wait the **AI assistant** label should appear (needs Vercel env + `VITE_AI_REPLY_URL`).
5. In A, click **Talk to a human** — AI should stop; B should see “Wants a human”.
6. Close / reopen the conversation from B.

### Sample data only (no Supabase)

Use **two windows of the same browser origin** is not enough for two signed-in roles (one session). Prefer Supabase for purchaser + admin together. You can still verify the bubble, guest form, Away toggle, and mock AI in one profile by signing in as staff, setting Away, signing out, then chatting as a guest in the same browser.

## 6. Files touched

See the project README “Live chat” section for the file list and local `npm run dev` notes.
