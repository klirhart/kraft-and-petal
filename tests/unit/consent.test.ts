// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { upgradeOpenGraphUrls } from '@/lib/analytics'
import { CONSENT_STORAGE_KEY, getConsent, hasAnalyticsConsent, setConsent } from '@/lib/consent'

afterEach(() => {
  window.localStorage.clear()
})

describe('consent', () => {
  it('starts undecided and stores essential or analytics', () => {
    expect(getConsent()).toBeNull()
    expect(hasAnalyticsConsent()).toBe(false)
    setConsent('essential')
    expect(getConsent()).toBe('essential')
    expect(window.localStorage.getItem(CONSENT_STORAGE_KEY)).toBe('essential')
    setConsent('analytics')
    expect(hasAnalyticsConsent()).toBe(true)
  })
})

describe('upgradeOpenGraphUrls', () => {
  it('turns relative og and twitter image URLs into absolute ones', () => {
    document.head.innerHTML = `
      <meta property="og:image" content="/og-image.png" />
      <meta property="og:url" content="/" />
      <meta name="twitter:image" content="/og-image.png" />
    `
    upgradeOpenGraphUrls('https://kraft-and-petal.clairelibrea.workers.dev')
    expect(document.querySelector('meta[property="og:image"]')?.getAttribute('content')).toBe(
      'https://kraft-and-petal.clairelibrea.workers.dev/og-image.png',
    )
    expect(document.querySelector('meta[property="og:url"]')?.getAttribute('content')).toBe(
      'https://kraft-and-petal.clairelibrea.workers.dev/',
    )
    expect(document.querySelector('meta[name="twitter:image"]')?.getAttribute('content')).toBe(
      'https://kraft-and-petal.clairelibrea.workers.dev/og-image.png',
    )
  })
})
