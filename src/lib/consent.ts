/** Cookie / analytics preference chosen on the banner. */
export type ConsentChoice = 'essential' | 'analytics'

export const CONSENT_STORAGE_KEY = 'kraft-petal-consent'
export const CONSENT_EVENT = 'kraft-petal-consent'

export function getConsent(): ConsentChoice | null {
  try {
    const value = window.localStorage.getItem(CONSENT_STORAGE_KEY)
    if (value === 'essential' || value === 'analytics') return value
  } catch {
    // Private mode or blocked storage: treat as undecided.
  }
  return null
}

export function setConsent(choice: ConsentChoice): void {
  try {
    window.localStorage.setItem(CONSENT_STORAGE_KEY, choice)
  } catch {
    // Still notify listeners so this session can react.
  }
  window.dispatchEvent(new CustomEvent(CONSENT_EVENT, { detail: choice }))
}

export function hasAnalyticsConsent(): boolean {
  return getConsent() === 'analytics'
}
