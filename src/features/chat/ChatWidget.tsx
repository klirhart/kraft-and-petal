import { useEffect, useId, useRef, useState } from 'react'
import { useLocation } from 'react-router'
import { Alert, Button, ButtonLink, Icon, Input, Textarea } from '@/components/ui'
import { signInHref, useAuth } from '@/features/auth'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { SHOP_CONFIG } from '@/lib/config'
import { data } from '@/lib/data'
import { friendlyMessage } from '@/lib/errors'
import { formatDateTime } from '@/lib/formatters'
import type { ChatConversation, ChatMessage } from '@/types'
import styles from './chat.module.css'
import { getOrCreateGuestKey, readGuestProfile, saveGuestProfile } from './guestKey'
import { chatSendLimitMessage, noteChatSend } from './rateLimit'
import { isSafeChatBody, sanitizeChatBody } from './sanitize'

function scheduleAiFallback(conversationId: string, guestKey: string | null) {
  const delays = [2_000, SHOP_CONFIG.aiFallbackMinutes * 60_000 + 1_000]
  for (const delay of delays) {
    window.setTimeout(() => {
      void data.chat.requestAiFallback(conversationId, guestKey).catch(() => undefined)
    }, delay)
  }
}

/**
 * Floating support chat for storefront visitors. Operators use the admin
 * Messages inbox instead; the bubble stays hidden on /admin routes.
 */
export function ChatWidget() {
  const auth = useAuth()
  const location = useLocation()
  const isAdminRoute = location.pathname.startsWith('/admin')
  const isNarrow = useMediaQuery('(max-width: 768px)')
  const titleId = useId()
  const [open, setOpen] = useState(false)
  const [conversation, setConversation] = useState<ChatConversation | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [draft, setDraft] = useState('')
  const [guestName, setGuestName] = useState(() => readGuestProfile()?.name ?? '')
  const [guestEmail, setGuestEmail] = useState(() => readGuestProfile()?.email ?? '')
  const [guestKey] = useState(() => (typeof window !== 'undefined' ? getOrCreateGuestKey() : null))
  const [busy, setBusy] = useState(false)
  const [typing, setTyping] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [booting, setBooting] = useState(false)
  const listRef = useRef<HTMLUListElement>(null)
  const isOperator = auth.isOperator
  const signedIn = Boolean(auth.session) && !isOperator

  useEffect(() => {
    if (!open || isAdminRoute || isOperator) return
    let active = true
    async function boot() {
      setBooting(true)
      setError(null)
      try {
        if (signedIn) {
          const next = await data.chat.getOrCreateMine()
          if (!active) return
          setConversation(next)
          const rows = await data.chat.listMineMessages(next.id)
          if (!active) return
          setMessages(rows)
          await data.chat.markRead(next.id, false)
        } else if (guestKey && guestName.trim() && guestEmail.includes('@')) {
          const next = await data.chat.startGuest({ name: guestName, email: guestEmail, guestKey })
          if (!active) return
          setConversation(next)
          const rows = await data.chat.listMineMessages(next.id, guestKey)
          if (!active) return
          setMessages(rows)
          await data.chat.markRead(next.id, false, guestKey)
        } else {
          setConversation(null)
          setMessages([])
        }
      } catch (err) {
        if (active) setError(friendlyMessage(err))
      } finally {
        if (active) setBooting(false)
      }
    }
    void boot()
    return () => {
      active = false
    }
  }, [open, signedIn, guestKey, guestName, guestEmail, isAdminRoute, isOperator])

  useEffect(() => {
    if (!conversation || isAdminRoute || isOperator) return
    const conversationId = conversation.id
    const key = signedIn ? null : guestKey
    return data.chat.subscribe(
      conversationId,
      () => {
        void data.chat.listMineMessages(conversationId, key).then((rows) => {
          setMessages(rows)
          if (open) void data.chat.markRead(conversationId, false, key)
        })
      },
      key,
    )
    // conversation.id is the stable subscription key; full object changes every refresh.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [conversation?.id, guestKey, signedIn, open, isAdminRoute, isOperator])

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight })
  }, [messages.length, typing, open])

  if (isAdminRoute || isOperator || auth.status === 'loading') return null

  const unread = conversation?.unread_customer ?? 0
  const needsGuestGate = !signedIn && !conversation

  async function startAsGuest(event: React.FormEvent) {
    event.preventDefault()
    if (!guestKey) return
    setBusy(true)
    setError(null)
    try {
      saveGuestProfile(guestName, guestEmail)
      const next = await data.chat.startGuest({ name: guestName, email: guestEmail, guestKey })
      setConversation(next)
      const rows = await data.chat.listMineMessages(next.id, guestKey)
      setMessages(rows)
    } catch (err) {
      setError(friendlyMessage(err))
    } finally {
      setBusy(false)
    }
  }

  async function send() {
    if (!conversation) return
    const body = sanitizeChatBody(draft)
    if (!isSafeChatBody(body)) {
      setError('Write a short message (up to 2,000 characters).')
      return
    }
    const bucket = signedIn ? auth.session!.userId : (guestKey ?? 'guest')
    if (!noteChatSend(bucket)) {
      setError(chatSendLimitMessage())
      return
    }
    setBusy(true)
    setError(null)
    setDraft('')
    try {
      await data.chat.sendMessage({
        conversationId: conversation.id,
        body,
        guestKey: signedIn ? null : guestKey,
      })
      const rows = await data.chat.listMineMessages(conversation.id, signedIn ? null : guestKey)
      setMessages(rows)
      setTyping(true)
      scheduleAiFallback(conversation.id, signedIn ? null : guestKey)
      window.setTimeout(() => setTyping(false), 2_500)
    } catch (err) {
      setError(friendlyMessage(err))
      setDraft(body)
    } finally {
      setBusy(false)
    }
  }

  async function requestHuman() {
    if (!conversation) return
    setBusy(true)
    setError(null)
    try {
      const next = await data.chat.requestHuman(conversation.id, signedIn ? null : guestKey)
      setConversation(next)
      await data.chat.sendMessage({
        conversationId: conversation.id,
        body: 'I would like to talk to a human, please.',
        guestKey: signedIn ? null : guestKey,
      })
      const rows = await data.chat.listMineMessages(conversation.id, signedIn ? null : guestKey)
      setMessages(rows)
    } catch (err) {
      setError(friendlyMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={styles.launcher} data-open={open ? 'true' : 'false'}>
      {open ? (
        <section className={styles.panel} aria-labelledby={titleId} role="dialog" aria-modal={isNarrow || undefined}>
          <header className={styles.panelHeader}>
            <div>
              <h2 id={titleId} className="type-heading-3">
                Chat with {SHOP_CONFIG.name}
              </h2>
              <p className={`type-caption ${styles.panelLead}`}>
                Shop team or AI assistant when we are away.
              </p>
            </div>
            <Button variant="ghost" iconOnly aria-label="Close chat" onClick={() => setOpen(false)}>
              <Icon name="close" />
            </Button>
          </header>
          <div className={styles.panelBody}>
            {!signedIn && needsGuestGate ? (
              <div className={styles.guestPrompt}>
                <p className="type-body">
                  Sign in for order help, or continue as a guest with your name and email.
                </p>
                <ButtonLink to={signInHref(location.pathname + location.search)} variant="secondary">
                  Sign in
                </ButtonLink>
                <form className={styles.guestForm} onSubmit={(event) => void startAsGuest(event)}>
                  <Input
                    label="Your name"
                    value={guestName}
                    onChange={(event) => setGuestName(event.target.value)}
                    autoComplete="name"
                    maxLength={80}
                  />
                  <Input
                    label="Email"
                    type="email"
                    value={guestEmail}
                    onChange={(event) => setGuestEmail(event.target.value)}
                    autoComplete="email"
                  />
                  {error ? <Alert variant="error">{error}</Alert> : null}
                  <Button type="submit" loading={busy} loadingLabel="Starting chat">
                    Start chat
                  </Button>
                </form>
              </div>
            ) : (
              <>
                {booting ? (
                  <p className={styles.empty} role="status">
                    Loading your messages…
                  </p>
                ) : messages.length === 0 ? (
                  <p className={styles.empty}>Ask about hours, delivery, or what is in the shop.</p>
                ) : (
                  <ul className={styles.messages} ref={listRef}>
                    {messages.map((message) => {
                      const mine = message.sender_type === 'customer'
                      return (
                        <li
                          key={message.id}
                          className={[styles.row, mine ? styles.rowMine : styles.rowOther].join(' ')}
                        >
                          {message.sender_type === 'ai' ? (
                            <span className={`type-caption ${styles.aiLabel}`}>AI assistant</span>
                          ) : message.sender_type === 'admin' ? (
                            <span className={`type-caption ${styles.aiLabel}`}>Shop team</span>
                          ) : null}
                          <p className={`type-body ${styles.bubbleMsg}`}>{message.body}</p>
                          <time className={`type-caption ${styles.meta}`} dateTime={message.created_at}>
                            {formatDateTime(message.created_at)}
                          </time>
                        </li>
                      )
                    })}
                  </ul>
                )}
                {typing ? (
                  <p className={`type-caption ${styles.typing}`} role="status">
                    Assistant is typing…
                  </p>
                ) : null}
                {error ? (
                  <p className={`type-caption ${styles.error}`} role="alert">
                    {error}
                  </p>
                ) : null}
                <div className={styles.composer}>
                  <div className={styles.actions}>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={busy || conversation?.human_requested}
                      onClick={() => void requestHuman()}
                    >
                      Talk to a human
                    </Button>
                    {conversation?.human_requested ? (
                      <span className={`type-caption ${styles.meta}`}>Flagged for the shop team</span>
                    ) : null}
                  </div>
                  <div className={styles.composerRow}>
                    <Textarea
                      label="Message"
                      value={draft}
                      onChange={(event) => setDraft(event.target.value)}
                      maxLength={2000}
                      rows={2}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' && !event.shiftKey) {
                          event.preventDefault()
                          void send()
                        }
                      }}
                    />
                    <Button
                      type="button"
                      loading={busy}
                      loadingLabel="Sending"
                      disabled={!draft.trim()}
                      onClick={() => void send()}
                    >
                      Send
                    </Button>
                  </div>
                </div>
              </>
            )}
          </div>
        </section>
      ) : null}
      <button
        type="button"
        className={styles.bubble}
        aria-expanded={open}
        aria-controls={open ? titleId : undefined}
        aria-label={unread > 0 ? `Open chat, ${unread} unread` : 'Open chat'}
        onClick={() => setOpen((value) => !value)}
      >
        <Icon name="message" />
        {unread > 0 && !open ? <span className={styles.badge}>{unread > 9 ? '9+' : unread}</span> : null}
      </button>
    </div>
  )
}
