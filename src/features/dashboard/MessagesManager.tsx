import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { Alert, Button, EmptyState, Textarea } from '@/components/ui'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { data } from '@/lib/data'
import { friendlyMessage } from '@/lib/errors'
import { formatDateTime, formatOrderNumber } from '@/lib/formatters'
import type { ChatConversation, ChatMessage, ChatSettings } from '@/types'
import { chatSendLimitMessage, noteChatSend } from '@/features/chat/rateLimit'
import { isSafeChatBody, sanitizeChatBody } from '@/features/chat/sanitize'
import styles from './messages.module.css'
import { notifyDashboardChanged } from './dashboardData'

function playPing() {
  try {
    const context = new AudioContext()
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    oscillator.type = 'sine'
    oscillator.frequency.value = 880
    gain.gain.value = 0.04
    oscillator.connect(gain)
    gain.connect(context.destination)
    oscillator.start()
    oscillator.stop(context.currentTime + 0.12)
  } catch {
    // Audio may be blocked until a gesture.
  }
}

async function maybeNotify(title: string, body: string) {
  if (typeof Notification === 'undefined') return
  if (Notification.permission === 'default') {
    try {
      await Notification.requestPermission()
    } catch {
      return
    }
  }
  if (Notification.permission === 'granted') {
    try {
      const note = new Notification(title, { body, silent: false })
      void note
    } catch {
      // Ignore browsers that block constructed notifications.
    }
  }
}

export function MessagesManager() {
  const isWide = useMediaQuery('(min-width: 768px)')
  const [settings, setSettings] = useState<ChatSettings | null>(null)
  const [conversations, setConversations] = useState<ChatConversation[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [draft, setDraft] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const knownUnread = useRef(0)
  const listRef = useRef<HTMLUListElement>(null)

  const selected = conversations.find((row) => row.id === selectedId) ?? null

  async function refreshInbox() {
    const [nextSettings, rows] = await Promise.all([data.chat.getSettings(), data.chat.listConversations()])
    setSettings(nextSettings)
    const unreadTotal = rows.reduce((sum, row) => sum + row.unread_admin, 0)
    if (unreadTotal > knownUnread.current) {
      playPing()
      void maybeNotify('New Kraft & Petal message', 'A purchaser sent a chat message.')
    }
    knownUnread.current = unreadTotal
    setConversations(rows)
    notifyDashboardChanged()
  }

  useEffect(() => {
    let active = true
    // Load inbox from the data layer (external store); state updates are intentional.
    // oxlint-disable-next-line react/set-state-in-effect
    void refreshInbox()
      .then(() => active && setLoading(false))
      .catch((err) => {
        if (active) {
          setError(friendlyMessage(err))
          setLoading(false)
        }
      })
    const unsubscribe = data.chat.subscribeInbox(() => {
      void refreshInbox().catch(() => undefined)
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [])

  useEffect(() => {
    if (!selectedId) return
    let active = true
    void data.chat.listMineMessages(selectedId).then((rows) => {
      if (active) setMessages(rows)
    })
    void data.chat.markRead(selectedId, true).then(() => refreshInbox())
    const unsubscribe = data.chat.subscribe(selectedId, () => {
      void data.chat.listMineMessages(selectedId).then((rows) => {
        if (active) setMessages(rows)
      })
      void data.chat.markRead(selectedId, true).then(() => refreshInbox())
    })
    return () => {
      active = false
      unsubscribe()
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- refresh on selection only
  }, [selectedId])

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight })
  }, [messages.length, selectedId])

  const threadMessages = selectedId ? messages : []

  async function toggleOnline() {
    if (!settings) return
    setBusy(true)
    setError(null)
    try {
      const next = await data.chat.setAdminOnline(!settings.admin_online)
      setSettings(next)
    } catch (err) {
      setError(friendlyMessage(err))
    } finally {
      setBusy(false)
    }
  }

  async function sendReply() {
    if (!selected) return
    const body = sanitizeChatBody(draft)
    if (!isSafeChatBody(body)) {
      setError('Write a short reply (up to 2,000 characters).')
      return
    }
    if (!noteChatSend(`admin:${selected.id}`)) {
      setError(chatSendLimitMessage())
      return
    }
    setBusy(true)
    setError(null)
    setDraft('')
    try {
      await data.chat.sendMessage({ conversationId: selected.id, body, asAdmin: true })
      const rows = await data.chat.listMineMessages(selected.id)
      setMessages(rows)
      await refreshInbox()
    } catch (err) {
      setError(friendlyMessage(err))
      setDraft(body)
    } finally {
      setBusy(false)
    }
  }

  async function setStatus(status: ChatConversation['status']) {
    if (!selected) return
    setBusy(true)
    setError(null)
    try {
      await data.chat.setStatus(selected.id, status)
      await refreshInbox()
    } catch (err) {
      setError(friendlyMessage(err))
    } finally {
      setBusy(false)
    }
  }

  if (loading) {
    return <p className={`type-body ${styles.secondary}`}>Loading messages…</p>
  }

  const showList = isWide || !selectedId
  const showThread = isWide || Boolean(selectedId)

  return (
    <div className={styles.layout}>
      <div className={styles.toolbar}>
        <div>
          <p className={`type-ui ${styles.secondary}`}>
            Availability:{' '}
            <strong>{settings?.admin_online ? 'Online' : 'Away'}</strong>
          </p>
          <p className={`type-caption ${styles.secondary}`}>
            When Away (or outside shop hours), the AI assistant may reply until you answer.
          </p>
        </div>
        <Button variant="secondary" loading={busy} onClick={() => void toggleOnline()}>
          {settings?.admin_online ? 'Set Away' : 'Set Online'}
        </Button>
      </div>

      {error ? <Alert variant="error">{error}</Alert> : null}

      <div className={styles.panes} data-split={isWide ? 'true' : 'false'}>
        {showList ? (
          <section className={styles.inbox} aria-label="Conversations">
            {conversations.length === 0 ? (
              <EmptyState heading="No messages yet" message="Purchaser chats will show here." />
            ) : (
              <ul className={styles.conversationList}>
                {conversations.map((row) => (
                  <li key={row.id}>
                    <button
                      type="button"
                      className={styles.conversation}
                      data-active={row.id === selectedId ? 'true' : 'false'}
                      onClick={() => setSelectedId(row.id)}
                    >
                      <span className={styles.conversationTop}>
                        <span className="type-ui-strong">{row.customer_name ?? 'Guest'}</span>
                        {row.unread_admin > 0 ? (
                          <span className={styles.unread}>{row.unread_admin}</span>
                        ) : null}
                      </span>
                      <span className={`type-caption ${styles.secondary}`}>
                        {row.status.replace('_', ' ')} · {formatDateTime(row.last_message_at)}
                      </span>
                      {row.order_id ? (
                        <Link
                          className={`type-caption ${styles.orderLink}`}
                          to={`/admin/orders?highlight=${row.order_id}`}
                          onClick={(event) => event.stopPropagation()}
                        >
                          Order {formatOrderNumber(row.order_id)}
                        </Link>
                      ) : null}
                      {row.human_requested ? (
                        <span className={`type-caption ${styles.flag}`}>Wants a human</span>
                      ) : null}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : null}

        {showThread ? (
          <section className={styles.thread} aria-label="Conversation">
            {!selected ? (
              <p className={`type-body ${styles.secondary}`}>Choose a conversation.</p>
            ) : (
              <>
                {!isWide ? (
                  <Button variant="ghost" onClick={() => setSelectedId(null)}>
                    Back to inbox
                  </Button>
                ) : null}
                <header className={styles.threadHeader}>
                  <div>
                    <h2 className="type-heading-3">{selected.customer_name ?? 'Guest'}</h2>
                    <p className={`type-caption ${styles.secondary}`}>
                      {selected.guest_email ?? 'Signed-in purchaser'} · {selected.status.replace('_', ' ')}
                    </p>
                  </div>
                  <div className={styles.threadActions}>
                    {selected.status !== 'closed' ? (
                      <Button variant="secondary" size="sm" disabled={busy} onClick={() => void setStatus('closed')}>
                        Close
                      </Button>
                    ) : (
                      <Button variant="secondary" size="sm" disabled={busy} onClick={() => void setStatus('open')}>
                        Reopen
                      </Button>
                    )}
                    {selected.status === 'waiting_admin' ? (
                      <Button variant="secondary" size="sm" disabled={busy} onClick={() => void setStatus('open')}>
                        Mark open
                      </Button>
                    ) : null}
                  </div>
                </header>
                <ul className={styles.messages} ref={listRef}>
                  {threadMessages.map((message) => (
                    <li
                      key={message.id}
                      className={[
                        styles.message,
                        message.sender_type === 'admin' ? styles.mine : styles.theirs,
                      ].join(' ')}
                    >
                      <span className={`type-caption ${styles.meta}`}>
                        {message.sender_type === 'ai'
                          ? 'AI assistant'
                          : message.sender_type === 'admin'
                            ? 'You'
                            : 'Customer'}{' '}
                        · {formatDateTime(message.created_at)}
                      </span>
                      <p className={`type-body ${styles.bubble}`}>{message.body}</p>
                    </li>
                  ))}
                </ul>
                {selected.status === 'closed' ? (
                  <p className={`type-ui ${styles.secondary}`}>This conversation is closed.</p>
                ) : (
                  <div className={styles.composer}>
                    <Textarea
                      label="Reply"
                      value={draft}
                      onChange={(event) => setDraft(event.target.value)}
                      maxLength={2000}
                      rows={3}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' && !event.shiftKey) {
                          event.preventDefault()
                          void sendReply()
                        }
                      }}
                    />
                    <Button
                      loading={busy}
                      loadingLabel="Sending"
                      disabled={!draft.trim()}
                      onClick={() => void sendReply()}
                    >
                      Send reply
                    </Button>
                  </div>
                )}
              </>
            )}
          </section>
        ) : null}
      </div>
    </div>
  )
}
