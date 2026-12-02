import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Button } from '@/components/ui'
import { watchConsentForAnalytics } from '@/lib/analytics'
import { getConsent, setConsent, type ConsentChoice } from '@/lib/consent'
import styles from './CookieBanner.module.css'

/**
 * Asks for analytics consent once. Essential storage (session, cart, this
 * choice) always runs. Analytics scripts load only after "Accept analytics".
 */
export function CookieBanner() {
  const [choice, setChoice] = useState<ConsentChoice | null>(() => getConsent())

  useEffect(() => watchConsentForAnalytics(), [])

  if (choice !== null) return null

  function accept(next: ConsentChoice) {
    setConsent(next)
    setChoice(next)
  }

  return (
    <aside className={styles.banner} role="region" aria-label="Cookie preferences" aria-live="polite">
      <div className={styles.inner}>
        <p className={`type-ui ${styles.copy}`}>
          We use essential cookies to keep you signed in and remember your cart. With your OK we also
          use analytics to see which pages help people find flowers. Read our{' '}
          <Link to="/privacy">privacy notice</Link>.
        </p>
        <div className={styles.actions}>
          <Button type="button" variant="secondary" onClick={() => accept('essential')}>
            Essential only
          </Button>
          <Button type="button" onClick={() => accept('analytics')}>
            Accept analytics
          </Button>
        </div>
      </div>
    </aside>
  )
}
