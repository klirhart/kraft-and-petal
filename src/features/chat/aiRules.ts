import { SHOP_CONFIG } from '@/lib/config'
import type { ChatConversation, ChatMessage, ChatSettings } from '@/types'

/** Shop hours in Asia/Manila: Tue–Sat 9–17, Sun 10–14, closed Mon. */
export function isWithinShopHours(now = new Date(), timeZone = SHOP_CONFIG.timeZone): boolean {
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

export function shouldOfferAiReply(input: {
  settings: ChatSettings
  conversation: ChatConversation
  messages: ChatMessage[]
  now?: Date
  fallbackMinutes?: number
}): boolean {
  const { settings, conversation, messages } = input
  const now = input.now ?? new Date()
  const fallbackMinutes = input.fallbackMinutes ?? SHOP_CONFIG.aiFallbackMinutes
  if (conversation.ai_paused || conversation.human_requested || conversation.status === 'closed') {
    return false
  }
  if (settings.admin_online && isWithinShopHours(now)) {
    const lastCustomer = [...messages].reverse().find((message) => message.sender_type === 'customer')
    const lastAdmin = [...messages].reverse().find((message) => message.sender_type === 'admin')
    if (lastCustomer) {
      const waitedMs = now.getTime() - new Date(lastCustomer.created_at).getTime()
      if (waitedMs < fallbackMinutes * 60_000) return false
      if (lastAdmin && new Date(lastAdmin.created_at) > new Date(lastCustomer.created_at)) return false
    }
  }
  // Away, off hours, or waited long enough while online.
  if (!settings.admin_online || !isWithinShopHours(now)) return true
  const lastCustomer = [...messages].reverse().find((message) => message.sender_type === 'customer')
  if (!lastCustomer) return false
  const lastAdminOrAi = [...messages]
    .reverse()
    .find((message) => message.sender_type === 'admin' || message.sender_type === 'ai')
  if (lastAdminOrAi && new Date(lastAdminOrAi.created_at) >= new Date(lastCustomer.created_at)) {
    return false
  }
  return now.getTime() - new Date(lastCustomer.created_at).getTime() >= fallbackMinutes * 60_000
}

export function buildSampleAiReply(question: string, productNames: string[]): {
  body: string
  flagHuman: boolean
} {
  const lower = question.toLowerCase()
  if (/refund|complaint|cancel|payment|charge|card|custom order|wedding/.test(lower)) {
    return {
      body: 'That needs a person from Kraft & Petal. I have flagged this chat for the team — use “Talk to a human” if you have not already, and we will follow up.',
      flagHuman: true,
    }
  }
  if (/hour|open|close/.test(lower)) {
    return {
      body: 'We are open Tuesday to Saturday, 9am to 5pm, and Sunday 10am to 2pm (Asia/Manila). Closed Monday.',
      flagHuman: false,
    }
  }
  if (/deliver/.test(lower)) {
    return {
      body: 'Yes — we deliver by hand on the day you choose at checkout. The earliest day is usually tomorrow.',
      flagHuman: false,
    }
  }
  if (/product|bouquet|flower|gift|stock|price|cost|php|₱/.test(lower)) {
    const list = productNames.slice(0, 4).join(', ')
    return {
      body: list
        ? `I can see bouquets and gifts such as ${list} in the shop. Open a product page for the exact price and stock — I will not invent those.`
        : 'Browse the shop for current bouquets and gifts. Prices and stock are only shown on each product page.',
      flagHuman: false,
    }
  }
  return {
    body: 'I am the Kraft & Petal assistant. Ask about hours, delivery, or what is in the shop. For refunds, complaints or payments, please talk to a human.',
    flagHuman: false,
  }
}
