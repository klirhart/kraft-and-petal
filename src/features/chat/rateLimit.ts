/** Client-side throttle so a busy tab cannot flood the API. Server still enforces its own limits. */
const WINDOW_MS = 60_000
const MAX_PER_WINDOW = 8

const sendsByBucket = new Map<string, number[]>()

export function noteChatSend(bucket: string): boolean {
  const now = Date.now()
  const prior = (sendsByBucket.get(bucket) ?? []).filter((stamp) => now - stamp < WINDOW_MS)
  if (prior.length >= MAX_PER_WINDOW) {
    sendsByBucket.set(bucket, prior)
    return false
  }
  prior.push(now)
  sendsByBucket.set(bucket, prior)
  return true
}

export function chatSendLimitMessage(): string {
  return 'Please wait a moment before sending more messages.'
}
