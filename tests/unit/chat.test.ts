import { describe, expect, it } from 'vitest'
import { buildSampleAiReply, isWithinShopHours, shouldOfferAiReply } from '@/features/chat/aiRules'
import { isSafeChatBody, sanitizeChatBody } from '@/features/chat/sanitize'
import type { ChatConversation, ChatMessage, ChatSettings } from '@/types'

const settingsOnline: ChatSettings = { admin_online: true, updated_at: '2026-01-01T00:00:00.000Z' }
const settingsAway: ChatSettings = { admin_online: false, updated_at: '2026-01-01T00:00:00.000Z' }

const conversation: ChatConversation = {
  id: 'c1',
  created_at: '2026-01-01T00:00:00.000Z',
  customer_id: 'u1',
  guest_name: null,
  guest_email: null,
  status: 'open',
  assigned_to: null,
  last_message_at: '2026-01-01T00:00:00.000Z',
  unread_admin: 0,
  unread_customer: 0,
  order_id: null,
  human_requested: false,
  ai_paused: false,
}

function message(partial: Partial<ChatMessage> & Pick<ChatMessage, 'sender_type' | 'created_at'>): ChatMessage {
  return {
    id: partial.id ?? `m-${partial.created_at}`,
    conversation_id: 'c1',
    sender_id: null,
    body: partial.body ?? 'Hello',
    read_at: null,
    ...partial,
  }
}

describe('sanitizeChatBody', () => {
  it('strips control characters and caps length', () => {
    expect(sanitizeChatBody('  hi\u0000 there  ')).toBe('hi there')
    expect(isSafeChatBody('')).toBe(false)
    expect(isSafeChatBody('ok')).toBe(true)
  })
})

describe('isWithinShopHours', () => {
  it('treats Monday as closed in Asia/Manila', () => {
    // Monday 10:00 UTC = Monday 18:00 Manila — still Monday.
    expect(isWithinShopHours(new Date('2026-03-02T10:00:00.000Z'))).toBe(false)
  })
})

describe('shouldOfferAiReply', () => {
  it('replies immediately when admin is Away', () => {
    const messages = [message({ sender_type: 'customer', created_at: '2026-06-02T02:00:00.000Z' })]
    expect(
      shouldOfferAiReply({
        settings: settingsAway,
        conversation,
        messages,
        now: new Date('2026-06-02T02:00:30.000Z'),
        fallbackMinutes: 3,
      }),
    ).toBe(true)
  })

  it('waits for the fallback window when admin is online in hours', () => {
    // Tuesday 10:00 Manila = Monday 26:00? Tue 02:00 UTC = Tue 10:00 Manila
    const now = new Date('2026-06-02T02:01:00.000Z')
    const messages = [message({ sender_type: 'customer', created_at: '2026-06-02T02:00:00.000Z' })]
    expect(
      shouldOfferAiReply({
        settings: settingsOnline,
        conversation,
        messages,
        now,
        fallbackMinutes: 3,
      }),
    ).toBe(false)
  })

  it('stops when the customer asked for a human', () => {
    expect(
      shouldOfferAiReply({
        settings: settingsAway,
        conversation: { ...conversation, human_requested: true },
        messages: [message({ sender_type: 'customer', created_at: '2026-06-02T02:00:00.000Z' })],
        now: new Date('2026-06-02T02:10:00.000Z'),
      }),
    ).toBe(false)
  })
})

describe('buildSampleAiReply', () => {
  it('escalates refund questions', () => {
    const reply = buildSampleAiReply('I want a refund', ['Garden Wrap'])
    expect(reply.flagHuman).toBe(true)
  })

  it('answers hours without inventing prices', () => {
    const reply = buildSampleAiReply('What are your hours?', ['Garden Wrap'])
    expect(reply.flagHuman).toBe(false)
    expect(reply.body.toLowerCase()).toContain('tuesday')
  })
})
