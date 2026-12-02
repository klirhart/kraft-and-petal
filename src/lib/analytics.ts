import { SHOP_CONFIG } from './config'
import { CONSENT_EVENT, hasAnalyticsConsent, type ConsentChoice } from './consent'

const SCRIPT_ID = 'cf-web-analytics'

let listening = false

function injectCloudflareBeacon(token: string): void {
  if (document.getElementById(SCRIPT_ID)) return
  const script = document.createElement('script')
  script.id = SCRIPT_ID
  script.defer = true
  script.src = 'https://static.cloudflareinsights.com/beacon.min.js'
  script.setAttribute('data-cf-beacon', JSON.stringify({ token }))
  document.head.appendChild(script)
}

/**
 * Starts analytics only when the visitor has accepted analytics cookies and a
 * public token is configured. Safe to call more than once.
 */
export function startAnalytics(): void {
  if (!hasAnalyticsConsent()) return
  const token = SHOP_CONFIG.analyticsToken.trim()
  if (!token) return
  injectCloudflareBeacon(token)
}

export function stopAnalytics(): void {
  document.getElementById(SCRIPT_ID)?.remove()
}

/** Keep analytics in sync with consent for the life of the page. */
export function watchConsentForAnalytics(): () => void {
  if (listening) return () => undefined
  listening = true
  startAnalytics()
  function onConsent(event: Event) {
    const choice = (event as CustomEvent<ConsentChoice>).detail
    if (choice === 'analytics') startAnalytics()
    else stopAnalytics()
  }
  window.addEventListener(CONSENT_EVENT, onConsent)
  return () => {
    listening = false
    window.removeEventListener(CONSENT_EVENT, onConsent)
  }
}

/**
 * Turns relative Open Graph image/url meta tags into absolute URLs so social
 * crawlers that visit the live site get a full link.
 */
export function upgradeOpenGraphUrls(origin: string = window.location.origin): void {
  for (const selector of ['meta[property="og:image"]', 'meta[property="og:url"]', 'meta[name="twitter:image"]']) {
    const element = document.querySelector(selector)
    if (!element) continue
    const content = element.getAttribute('content')
    if (content?.startsWith('/')) element.setAttribute('content', `${origin}${content}`)
  }
}
