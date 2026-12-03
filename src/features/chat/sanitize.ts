/** Strip control characters and cap length before storage or display. */
export function sanitizeChatBody(raw: string, max = 2000): string {
  return raw
    // oxlint-disable-next-line no-control-regex -- intentional strip of ASCII controls
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
}

export function isSafeChatBody(raw: string): boolean {
  const body = sanitizeChatBody(raw)
  return body.length >= 1 && body.length <= 2000
}
