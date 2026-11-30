'use client'

import { useCallback, useEffect, useState } from 'react'
import type { CSSProperties } from 'react'
import { useRealtime } from '@/lib/socket'

type Tracked = {
  number: string; status: string; type: string; tableName: string | null; storeName: string; currency: string; paid: boolean; subtotal: number
  createdAt: string; tableToken: string | null; feedbackGiven: boolean; rejectReason: string | null
  items: { id: string; name: string; qty: number; total: number; modifiers: { name: string }[]; note: string | null }[]
}

const STEPS = [
  { key: 'pending', label: 'Sent', icon: '📨' },
  { key: 'accepted', label: 'Confirmed', icon: '✓' },
  { key: 'preparing', label: 'Cooking', icon: '🍳' },
  { key: 'ready', label: 'Ready', icon: '🔔' },
]
const RANK: Record<string, number> = { pending: 0, accepted: 1, preparing: 2, ready: 3, served: 3, completed: 3 }
const MESSAGE: Record<string, string> = {
  pending: 'Waiting for the restaurant to confirm',
  accepted: 'Confirmed — the kitchen has your order',
  preparing: 'Your food is being prepared',
  ready: 'Ready! It is on the way',
  served: 'Served — enjoy your meal',
  completed: 'Completed — thank you!',
  rejected: 'The restaurant could not take this order',
  cancelled: 'This order was cancelled',
}

export default function OrderTracker({ token }: { token: string }) {
  const [order, setOrder] = useState<Tracked | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [rating, setRating] = useState(0)
  const [comment, setComment] = useState('')
  const [sent, setSent] = useState(false)
  const [accent, setAccent] = useState('#f97316')

  const load = useCallback(async () => {
    const res = await fetch(`/api/orders/public/orders/${token}`, { cache: 'no-store' })
    const data = await res.json().catch(() => null)
    if (!res.ok) return setError(data?.error ?? 'Order not found')
    setOrder(data)
  }, [token])

  useEffect(() => { void load() }, [load])
  useEffect(() => {
    if (!order?.tableToken) return
    fetch(`/api/orders/public/tables/${order.tableToken}`).then((r) => r.json()).then((t) => fetch(`/api/catalog/public/menu/${t.restaurant.slug}`)).then((r) => r.json()).then((m) => m?.accentColor && setAccent(m.accentColor)).catch(() => {})
  }, [order?.tableToken])

  useRealtime(null, (e) => {
    if (e.type.startsWith('order.')) void load()
    if (e.type === 'order.ready' && 'vibrate' in navigator) navigator.vibrate?.([200, 100, 200])
  }, { watch: { track: token } })

  async function sendFeedback() {
    const res = await fetch(`/api/orders/public/orders/${token}/feedback`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ rating, comment: comment || undefined }) })
    if (res.ok || res.status === 409) setSent(true)
  }

  const style = { '--mb-accent': accent } as CSSProperties
  if (error) return <main className="mb mbt" style={style}><div className="mbt-card mbt-head"><h1>Order not found</h1><p>{error}</p></div></main>
  if (!order) return <main className="mb mbt" style={style}><div className="mbt-card mbt-head"><small>Loading your order…</small></div></main>

  const money = (n: number) => new Intl.NumberFormat('en', { style: 'currency', currency: order.currency }).format(n)
  const rank = RANK[order.status] ?? -1
  const failed = order.status === 'rejected' || order.status === 'cancelled'

  return (
    <main className="mb mbt" style={style}>
      <section className="mbt-card mbt-head">
        <small>{order.storeName}{order.tableName ? ` · Table ${order.tableName}` : ''}</small>
        <div className="mbt-number">#{order.number}</div>
        <span className="mbt-status">{order.paid ? '✓ Paid — ' : ''}{MESSAGE[order.status] ?? order.status}</span>
        {order.rejectReason && failed && <p style={{ color: '#be123c', marginTop: 10 }}>{order.rejectReason}</p>}
        {!failed && <div className="mbt-steps">
          {STEPS.map((s, i) => <div key={s.key} className={`${rank >= i ? 'is-done' : ''} ${rank === i && rank < 3 ? 'is-now' : ''}`}><i>{s.icon}</i>{s.label}</div>)}
        </div>}
      </section>

      <section className="mbt-card">
        <ul className="mbt-items">
          {order.items.filter((i) => i.qty > 0).map((i) => <li key={i.id}><span>{i.qty} × {i.name}{(i.modifiers?.length > 0 || i.note) && <small>{[...i.modifiers.map((m) => m.name), i.note].filter(Boolean).join(' · ')}</small>}</span><b>{money(i.total)}</b></li>)}
          <li style={{ borderTop: '1px solid var(--mb-line)', paddingTop: 10 }}><b>Subtotal</b><b>{money(order.subtotal)}</b></li>
        </ul>
        <p className="mb-sheet-note" style={{ marginTop: 10 }}>Tax and service charge are added on your bill.</p>
      </section>

      <section className="mbt-card mbt-actions">
        {order.tableToken && <a className="mbt-link" href={`/table/${order.tableToken}`}>+ Order more</a>}
        {order.tableToken && <button type="button" className="mbt-link ghost" style={{ border: 0, font: 'inherit', cursor: 'pointer' }} onClick={() => fetch(`/api/orders/public/tables/${order.tableToken}/call`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"reason":"bill"}' })}>🧾 Ask for the bill</button>}
      </section>

      {(order.paid || ['served', 'completed', 'ready'].includes(order.status)) && !order.feedbackGiven && <section className="mbt-card mbt-head">
        {sent ? <p><b>Thank you for your feedback! 🙏</b></p> : <>
          <b>How was your meal?</b>
          <div className="mbt-stars">{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" aria-label={`${n} stars`} className={n <= rating ? 'is-on' : ''} onClick={() => setRating(n)}>★</button>)}</div>
          {rating > 0 && <>
            <textarea placeholder="Tell us more (optional)" value={comment} onChange={(e) => setComment(e.target.value)} maxLength={1000} />
            <button type="button" className="mbo-primary big" style={{ marginTop: 10 }} onClick={() => void sendFeedback()}>Send feedback</button>
          </>}
        </>}
      </section>}
    </main>
  )
}
