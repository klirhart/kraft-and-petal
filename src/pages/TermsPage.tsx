import { Link } from 'react-router'
import { PageContainer, PageTitle } from '@/components/layout'
import { usePageTitle } from '@/hooks/usePageTitle'
import { SHOP_CONFIG } from '@/lib/config'
import styles from './pages.module.css'

export default function TermsPage() {
  usePageTitle('Terms')
  const { name, contact } = SHOP_CONFIG
  return (
    <PageContainer width="narrow">
      <article className={styles.prose}>
        <PageTitle className="type-display">Terms of use</PageTitle>
        <p className={`type-body ${styles.secondary}`}>
          The rules for using the {name} online shop and placing an order.
        </p>

        <section aria-labelledby="terms-shop">
          <h2 id="terms-shop">The shop</h2>
          <p className="type-body">
            {name} sells hand-tied flowers and small gifts for personal use. By browsing or ordering
            you agree to these terms. If you do not agree, please do not place an order.
          </p>
        </section>

        <section aria-labelledby="terms-orders">
          <h2 id="terms-orders">Orders and delivery</h2>
          <ul className={`type-body ${styles.bullets}`}>
            <li>An order is a request. We confirm it when stock and delivery capacity allow.</li>
            <li>Prices are in Philippine pesos and include the items shown at checkout.</li>
            <li>We deliver on the date you choose, within the windows shown at checkout.</li>
            <li>
              Flowers are fresh and perishable. If something arrives damaged, contact us the same day
              with a photo and we will make it right where we can.
            </li>
          </ul>
        </section>

        <section aria-labelledby="terms-payment">
          <h2 id="terms-payment">Payment</h2>
          <p className="type-body">
            Online payment on this site is currently simulated for demonstration. No card details are
            taken through the shop. When live payments are added, the checkout screen will say so
            clearly.
          </p>
        </section>

        <section aria-labelledby="terms-accounts">
          <h2 id="terms-accounts">Accounts</h2>
          <p className="type-body">
            Keep your password private. You are responsible for activity under your account. We may
            suspend an account that is used to harm the shop or other customers.
          </p>
        </section>

        <section aria-labelledby="terms-content">
          <h2 id="terms-content">Site content</h2>
          <p className="type-body">
            Product photos and copy on this site belong to {name}. You may not copy them for another
            shop or listing without our permission.
          </p>
        </section>

        <section aria-labelledby="terms-contact">
          <h2 id="terms-contact">Questions</h2>
          <p className="type-body">
            For order help or questions about these terms, email{' '}
            <a href={`mailto:${contact.email}`}>{contact.email}</a>. Our privacy practices are
            described on the <Link to="/privacy">privacy page</Link>.
          </p>
        </section>
      </article>
    </PageContainer>
  )
}
