import { Link } from 'react-router'
import { PageContainer, PageTitle } from '@/components/layout'
import { usePageTitle } from '@/hooks/usePageTitle'
import { SHOP_CONFIG } from '@/lib/config'
import styles from './pages.module.css'

export default function PrivacyPage() {
  usePageTitle('Privacy')
  const { name, contact, siteUrl } = SHOP_CONFIG
  return (
    <PageContainer width="narrow">
      <article className={styles.prose}>
        <PageTitle className="type-display">Privacy</PageTitle>
        <p className={`type-body ${styles.secondary}`}>
          How {name} collects and uses personal information when you visit this shop.
        </p>

        <section aria-labelledby="privacy-who">
          <h2 id="privacy-who">Who we are</h2>
          <p className="type-body">
            {name} is a small flower shop at {contact.addressLines.join(', ')}. You can reach us at{' '}
            <a href={`mailto:${contact.email}`}>{contact.email}</a>.
          </p>
        </section>

        <section aria-labelledby="privacy-collect">
          <h2 id="privacy-collect">What we collect</h2>
          <ul className={`type-body ${styles.bullets}`}>
            <li>Account details you enter when you sign up: name, email and password.</li>
            <li>Order details: what you buy, the delivery address, phone number, date and any note.</li>
            <li>
              Technical data the browser needs to keep you signed in and to remember your cart and
              cookie choice.
            </li>
            <li>
              If you accept analytics cookies, anonymous page-view data so we can see which pages are
              used.
            </li>
            <li>
              Live chat messages you send through the shop chat, including your name and email when
              you chat as a guest. Messages are stored so the shop team can reply.
            </li>
          </ul>
        </section>

        <section aria-labelledby="privacy-use">
          <h2 id="privacy-use">How we use it</h2>
          <p className="type-body">
            We use your details to create your account, fulfil and deliver orders, answer questions
            you send us, and keep the shop secure. We do not sell your information.
          </p>
          <p className="type-body">
            When the shop team is away or outside opening hours, an automated AI assistant may reply
            to some chat messages using only shop hours, delivery information, product names and our
            published FAQs. It does not invent prices or policies. You can ask to talk to a human at
            any time; those chats are flagged for staff. Chat transcripts are kept with our database
            provider so we can support you.
          </p>
        </section>

        <section aria-labelledby="privacy-cookies">
          <h2 id="privacy-cookies">Cookies and similar storage</h2>
          <p className="type-body">
            Essential storage keeps you signed in, holds your cart and remembers whether you accepted
            analytics. Analytics storage is used only after you choose &ldquo;Accept analytics&rdquo;
            on the cookie banner. You can change that choice by clearing site data for this shop and
            revisiting.
          </p>
        </section>

        <section aria-labelledby="privacy-share">
          <h2 id="privacy-share">Who else sees it</h2>
          <p className="type-body">
            Orders and accounts are stored with our hosting and database providers so the shop can
            run. They process data only on our instructions. Payment on this site is simulated and
            does not collect card numbers.
          </p>
        </section>

        <section aria-labelledby="privacy-keep">
          <h2 id="privacy-keep">How long we keep it</h2>
          <p className="type-body">
            We keep account and order records while your account is open and for as long as we need
            them for delivery, support and legal duties. You can ask us to delete your account by
            emailing {contact.email}.
          </p>
        </section>

        <section aria-labelledby="privacy-rights">
          <h2 id="privacy-rights">Your choices</h2>
          <p className="type-body">
            Email us to ask for a copy of your data, to correct it, or to delete your account. For
            questions about this notice, write to {contact.email}. This page applies to {siteUrl}.
          </p>
          <p className="type-body">
            See also our <Link to="/terms">terms of use</Link>.
          </p>
        </section>
      </article>
    </PageContainer>
  )
}
