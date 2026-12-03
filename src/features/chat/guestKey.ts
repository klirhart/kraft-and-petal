const GUEST_KEY_STORAGE = 'kraft-petal.chat-guest-key.v1'

/** Stable anonymous key for guest chats in this browser. */
export function getOrCreateGuestKey(): string {
  try {
    const existing = window.localStorage.getItem(GUEST_KEY_STORAGE)
    if (existing && existing.length >= 16) return existing
    const next =
      typeof crypto.randomUUID === 'function'
        ? `${crypto.randomUUID()}${crypto.randomUUID()}`
        : `guest-${Date.now()}-${Math.random().toString(36).slice(2)}`
    window.localStorage.setItem(GUEST_KEY_STORAGE, next)
    return next
  } catch {
    return `guest-session-${Date.now()}`
  }
}

export function readGuestProfile(): { name: string; email: string } | null {
  try {
    const raw = window.localStorage.getItem('kraft-petal.chat-guest-profile.v1')
    if (!raw) return null
    const parsed = JSON.parse(raw) as { name?: string; email?: string }
    if (!parsed.name?.trim() || !parsed.email?.includes('@')) return null
    return { name: parsed.name.trim(), email: parsed.email.trim().toLowerCase() }
  } catch {
    return null
  }
}

export function saveGuestProfile(name: string, email: string): void {
  try {
    window.localStorage.setItem(
      'kraft-petal.chat-guest-profile.v1',
      JSON.stringify({ name: name.trim(), email: email.trim().toLowerCase() }),
    )
  } catch {
    // Private mode: guest can still chat for this visit.
  }
}
