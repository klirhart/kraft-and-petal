/**
 * Vercel serverless function: the only place the AI provider key is used.
 * Deploy this project (or just `/api`) to Vercel and set the env vars listed
 * in docs/live-chat-setup.md. Never prefix these secrets with VITE_ / NEXT_PUBLIC_.
 *
 * Expected JSON body: { conversationId: string, guestKey?: string | null }
 * Auth: Bearer <supabase access token> for signed-in purchasers, or guestKey for guests.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

type SenderType = 'customer' | 'admin' | 'ai'

interface ConversationRow {
  id: string
  status: 'open' | 'waiting_admin' | 'closed'
  customer_id: string | null
  guest_key: string | null
  human_requested: boolean
  ai_paused: boolean
  unread_customer: number
  unread_admin: number
}

interface MessageRow {
  id: string
  created_at: string
  conversation_id: string
  sender_type: SenderType
  sender_id: string | null
  body: string
  read_at: string | null
}

interface SettingsRow {
  admin_online: boolean
  updated_at: string
}

const FAQS: { question: string; answer: string }[] = [
  {
    question: 'What are your opening hours?',
    answer:
      'We are open Tuesday to Saturday, 9am to 5pm, and Sunday 10am to 2pm (Asia/Manila). Closed on Monday.',
  },
  {
    question: 'Do you deliver?',
    answer:
      'Yes. We deliver by hand on the day you choose at checkout. The earliest delivery is usually the next day.',
  },
  {
    question: 'Where are you based?',
    answer: 'Kraft & Petal is at 12 Garden Row, Quezon City. You can also order online for delivery.',
  },
  {
    question: 'How are bouquets wrapped?',
    answer: 'We wrap in kraft paper and twine, with a card for your note. No plastic sleeves.',
  },
  {
    question: 'Can I change or cancel an order?',
    answer:
      'For changes, cancellations, refunds or payment problems, ask to talk to a human so the shop team can help.',
  },
]

const userHits = new Map<string, number[]>()
const ipHits = new Map<string, number[]>()

function env(name: string): string {
  return (process.env[name] ?? '').trim()
}

function sanitize(raw: string, max = 2000): string {
  return raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
}

function withinLimit(map: Map<string, number[]>, key: string, max: number, windowMs: number): boolean {
  const now = Date.now()
  const prior = (map.get(key) ?? []).filter((stamp) => now - stamp < windowMs)
  if (prior.length >= max) {
    map.set(key, prior)
    return false
  }
  prior.push(now)
  map.set(key, prior)
  return true
}

function isWithinShopHours(now = new Date(), timeZone = 'Asia/Manila'): boolean {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    weekday: 'short',
    hour: 'numeric',
    hour12: false,
  }).formatToParts(now)
  const weekday = parts.find((part) => part.type === 'weekday')?.value ?? ''
  const hour = Number(parts.find((part) => part.type === 'hour')?.value ?? '0')
  if (weekday === 'Mon') return false
  if (weekday === 'Sun') return hour >= 10 && hour < 14
  return hour >= 9 && hour < 17
}

function shouldOfferAiReply(input: {
  settings: SettingsRow
  conversation: ConversationRow
  messages: MessageRow[]
  fallbackMinutes: number
  now?: Date
}): boolean {
  const { settings, conversation, messages, fallbackMinutes } = input
  const now = input.now ?? new Date()
  if (conversation.ai_paused || conversation.human_requested || conversation.status === 'closed') {
    return false
  }
  const lastCustomer = [...messages].reverse().find((message) => message.sender_type === 'customer')
  if (!lastCustomer) return false
  const lastAdminOrAi = [...messages]
    .reverse()
    .find((message) => message.sender_type === 'admin' || message.sender_type === 'ai')
  if (lastAdminOrAi && new Date(lastAdminOrAi.created_at) >= new Date(lastCustomer.created_at)) {
    return false
  }
  if (!settings.admin_online || !isWithinShopHours(now)) return true
  return now.getTime() - new Date(lastCustomer.created_at).getTime() >= fallbackMinutes * 60_000
}

function buildSystemPrompt(productLines: string[]): string {
  const faqBlock = FAQS.map((item) => `Q: ${item.question}\nA: ${item.answer}`).join('\n\n')
  return [
    'You are a friendly assistant for Kraft & Petal, a small flower shop in Quezon City.',
    'Answer only from the shop hours, delivery info, FAQ answers, and product names provided below.',
    'Never invent prices, stock levels, discounts, or policies.',
    'If you do not know, or the question is about refunds, complaints, custom orders, or payment problems, say a team member will follow up and that the chat has been flagged for the shop team. Keep replies short (2–4 sentences).',
    '',
    'Shop hours: Tuesday to Saturday 9am–5pm, Sunday 10am–2pm, closed Monday (Asia/Manila).',
    'Delivery: hand delivery on the chosen checkout day; earliest is usually tomorrow.',
    '',
    'FAQs:',
    faqBlock,
    '',
    'Active products (names only — do not invent prices):',
    productLines.length ? productLines.join('\n') : '(none listed)',
  ].join('\n')
}

async function callGemini(apiKey: string, system: string, question: string): Promise<string> {
  const model = env('GEMINI_MODEL') || 'gemini-2.0-flash'
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: question }] }],
        generationConfig: { temperature: 0.3, maxOutputTokens: 220 },
      }),
    },
  )
  if (!response.ok) {
    throw new Error(`Gemini error ${response.status}`)
  }
  const json = (await response.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[]
  }
  const text = json.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('') ?? ''
  return sanitize(text, 1200)
}

async function callGroq(apiKey: string, system: string, question: string): Promise<string> {
  const model = env('GROQ_MODEL') || 'llama-3.1-8b-instant'
  const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.3,
      max_tokens: 220,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: question },
      ],
    }),
  })
  if (!response.ok) {
    throw new Error(`Groq error ${response.status}`)
  }
  const json = (await response.json()) as { choices?: { message?: { content?: string } }[] }
  return sanitize(json.choices?.[0]?.message?.content ?? '', 1200)
}

function needsHumanEscalation(question: string, answer: string): boolean {
  const blob = `${question}\n${answer}`.toLowerCase()
  return /refund|complaint|cancel|payment|charge|card|custom order|wedding|team member will follow|flagged/.test(
    blob,
  )
}

function serviceClient(): SupabaseClient {
  const url = env('SUPABASE_URL')
  const key = env('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !key) {
    throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required on the server.')
  }
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
}

function clientIp(req: { headers?: Record<string, string | string[] | undefined> }): string {
  const forwarded = req.headers?.['x-forwarded-for']
  if (typeof forwarded === 'string' && forwarded.trim()) return forwarded.split(',')[0]!.trim()
  if (Array.isArray(forwarded) && forwarded[0]) return forwarded[0].split(',')[0]!.trim()
  return 'unknown'
}

function headerValue(
  headers: Record<string, string | string[] | undefined> | undefined,
  name: string,
): string {
  const value = headers?.[name] ?? headers?.[name.toLowerCase()]
  return typeof value === 'string' ? value : Array.isArray(value) ? (value[0] ?? '') : ''
}

/** Allow the Cloudflare shop (and optional extras) to call this API from the browser. */
function applyCors(
  req: { headers?: Record<string, string | string[] | undefined> },
  res: { setHeader: (name: string, value: string) => void },
): void {
  const origin = headerValue(req.headers, 'origin').trim()
  const allowed = new Set(
    [
      'https://kraft-and-petal.clairelibrea.workers.dev',
      env('SHOP_ORIGIN'),
      ...env('CORS_ALLOWED_ORIGINS')
        .split(',')
        .map((entry) => entry.trim()),
    ].filter(Boolean),
  )
  const ok =
    origin &&
    (allowed.has(origin) ||
      /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) ||
      origin.endsWith('.vercel.app'))
  if (ok) {
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Vary', 'Origin')
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'content-type, authorization')
  res.setHeader('Access-Control-Max-Age', '86400')
}

export default async function handler(
  req: {
    method?: string
    headers?: Record<string, string | string[] | undefined>
    body?: unknown
  },
  res: {
    status: (code: number) => { json: (body: unknown) => void; end: () => void }
    setHeader: (name: string, value: string) => void
  },
) {
  res.setHeader('Cache-Control', 'no-store')
  applyCors(req, res)
  if (req.method === 'OPTIONS') {
    res.status(204).end()
    return
  }
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' })
    return
  }

  try {
    const body = (typeof req.body === 'string' ? JSON.parse(req.body) : req.body) as {
      conversationId?: string
      guestKey?: string | null
    }
    const conversationId = sanitize(body.conversationId ?? '', 80)
    const guestKey = body.guestKey ? sanitize(String(body.guestKey), 128) : null
    if (!conversationId) {
      res.status(400).json({ error: 'conversationId is required' })
      return
    }

    const authHeader = req.headers?.authorization
    const token =
      typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')
        ? authHeader.slice(7).trim()
        : ''

    const ip = clientIp(req)
    const perUser = Number(env('AI_RATE_LIMIT_PER_USER') || '10')
    const perIp = Number(env('AI_RATE_LIMIT_PER_IP') || '30')
    if (!withinLimit(ipHits, ip, perIp, 60_000)) {
      res.status(429).json({ error: 'Too many requests from this network.' })
      return
    }

    const supabase = serviceClient()
    let userId: string | null = null
    if (token) {
      const { data: userData, error } = await supabase.auth.getUser(token)
      if (error || !userData.user) {
        res.status(401).json({ error: 'Invalid login token.' })
        return
      }
      userId = userData.user.id
    } else if (!guestKey || guestKey.length < 16) {
      res.status(401).json({ error: 'Sign in or provide a guest key.' })
      return
    }

    const rateKey = userId ?? `guest:${guestKey}`
    if (!withinLimit(userHits, rateKey, perUser, 60_000)) {
      res.status(429).json({ error: 'Too many assistant requests. Try again shortly.' })
      return
    }

    const { data: conversation, error: conversationError } = await supabase
      .from('chat_conversations')
      .select('*')
      .eq('id', conversationId)
      .single()
    if (conversationError || !conversation) {
      res.status(404).json({ error: 'Conversation not found.' })
      return
    }
    const row = conversation as ConversationRow
    const allowed =
      (userId && row.customer_id === userId) || (guestKey && row.guest_key === guestKey)
    if (!allowed) {
      res.status(403).json({ error: 'Not your conversation.' })
      return
    }

    const { data: settings } = await supabase
      .from('shop_chat_settings')
      .select('admin_online, updated_at')
      .eq('id', 1)
      .single()
    const { data: messages } = await supabase
      .from('chat_messages')
      .select('*')
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: true })

    const messageRows = (messages ?? []) as MessageRow[]
    const fallbackMinutes = Number(env('AI_FALLBACK_MINUTES') || '3')
    if (
      !shouldOfferAiReply({
        settings: (settings as SettingsRow) ?? { admin_online: false, updated_at: new Date().toISOString() },
        conversation: row,
        messages: messageRows,
        fallbackMinutes,
      })
    ) {
      res.status(204).end()
      return
    }

    const lastCustomer = [...messageRows].reverse().find((message) => message.sender_type === 'customer')
    if (!lastCustomer) {
      res.status(204).end()
      return
    }
    const question = sanitize(lastCustomer.body, 2000)
    if (question.length < 1) {
      res.status(400).json({ error: 'Empty question.' })
      return
    }

    const { data: products } = await supabase
      .from('products')
      .select('name, is_active')
      .eq('is_active', true)
      .order('name')
      .limit(40)
    const productLines = (products ?? []).map((product: { name: string }) => `- ${product.name}`)
    const system = buildSystemPrompt(productLines)

    const provider = (env('AI_PROVIDER') || 'gemini').toLowerCase()
    let answer = ''
    if (provider === 'groq') {
      const key = env('GROQ_API_KEY')
      if (!key) {
        res.status(500).json({ error: 'GROQ_API_KEY is not configured.' })
        return
      }
      answer = await callGroq(key, system, question)
    } else {
      const key = env('GEMINI_API_KEY')
      if (!key) {
        res.status(500).json({ error: 'GEMINI_API_KEY is not configured.' })
        return
      }
      answer = await callGemini(key, system, question)
    }

    if (!answer) {
      answer =
        'I am not sure from the shop information I have. I have flagged this for the Kraft & Petal team so a person can follow up.'
    }

    const flag = needsHumanEscalation(question, answer)
    if (flag) {
      await supabase
        .from('chat_conversations')
        .update({ human_requested: true, ai_paused: true, status: 'waiting_admin' })
        .eq('id', conversationId)
    }

    const { data: inserted, error: insertError } = await supabase
      .from('chat_messages')
      .insert({
        conversation_id: conversationId,
        sender_type: 'ai',
        sender_id: null,
        body: answer,
      })
      .select('*')
      .single()
    if (insertError || !inserted) {
      res.status(500).json({ error: insertError?.message || 'Could not store AI reply.' })
      return
    }

    await supabase
      .from('chat_conversations')
      .update({
        last_message_at: new Date().toISOString(),
        unread_customer: (row.unread_customer ?? 0) + 1,
      })
      .eq('id', conversationId)

    res.status(200).json(inserted)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected error'
    res.status(500).json({ error: message })
  }
}
