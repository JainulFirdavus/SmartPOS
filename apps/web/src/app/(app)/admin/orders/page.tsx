'use client'

import { useCallback, useState } from 'react'
import { Check, ChefHat, Clock, Inbox, PartyPopper, X } from 'lucide-react'
import { CHANNEL_LABELS, ORDER_TYPE_LABELS, type Channel, type OrderType } from '@rp/common/features'
import { Badge, Button, Card, EmptyState, PageHeader, Segmented, Spinner, useUI } from '@/components/ui'
import { api } from '@/lib/api'
import { useData } from '@/lib/hooks'
import { cx, minutesSince, money, time } from '@/lib/format'
import { useAdmin, useAdminEvents } from '../session'
import { BranchPicker, withBranch } from '../branch'

type Order = { id: string; outletId: string; number: string; channel: Channel; type: OrderType; status: string; tableName: string | null; customerName: string | null; note: string | null; subtotal: number; createdAt: string; items: { id: string; name: string; qty: number; modifiers: { name: string }[]; note: string | null; kdsDone: boolean }[] }

const COLUMNS = [
  { key: 'waiting', title: 'Waiting', statuses: ['pending'], icon: Inbox, tone: 'warning' as const },
  { key: 'kitchen', title: 'In the kitchen', statuses: ['accepted', 'preparing'], icon: ChefHat, tone: 'info' as const },
  { key: 'ready', title: 'Ready', statuses: ['ready'], icon: PartyPopper, tone: 'success' as const },
  { key: 'done', title: 'Served & done', statuses: ['served', 'completed', 'rejected', 'cancelled'], icon: Check, tone: 'neutral' as const },
]

export default function LiveOrders() {
  const { token, currency, branch, branchQs, multiBranch, outletName } = useAdmin()
  const { toast } = useUI()
  const [channel, setChannel] = useState<'ALL' | Channel>('ALL')
  const { data, loading, reload } = useData<Order[]>(withBranch('/orders/orders?scope=today', branchQs), token, { interval: 30000 })
  const showBranch = multiBranch && !branch
  useAdminEvents(['order.*'], useCallback(() => void reload(), [reload]))

  const act = async (o: Order, action: 'accept' | 'reject' | 'preparing' | 'ready' | 'served') => {
    try {
      if (action === 'accept') await api(`/orders/orders/${o.id}/accept`, { method: 'POST', token })
      else if (action === 'reject') await api(`/orders/orders/${o.id}/reject`, { body: { reason: 'Sorry, we cannot take this order right now' }, token })
      else await api(`/orders/orders/${o.id}/status`, { body: { status: action }, token })
      void reload()
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }

  const list = (data ?? []).filter((o) => channel === 'ALL' || o.channel === channel)
  return (
    <>
      <PageHeader title="Live orders" subtitle="Every order from the POS, QR tables and kiosk in the last 24 hours. Updates instantly."
        actions={<><BranchPicker /><Segmented value={channel} onChange={setChannel} size="sm" options={[{ value: 'ALL', label: 'All' }, { value: 'QR', label: 'QR' }, { value: 'POS', label: 'POS' }, { value: 'KIOSK', label: 'Kiosk' }, { value: 'MOBILE', label: 'Mobile' }]} /></>} />
      {loading && !data ? <Spinner /> : (
        <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-4">
          {COLUMNS.map((col) => {
            const items = list.filter((o) => col.statuses.includes(o.status)).sort((a, b) => (col.key === 'done' ? +new Date(b.createdAt) - +new Date(a.createdAt) : +new Date(a.createdAt) - +new Date(b.createdAt)))
            return (
              <div key={col.key} className="flex min-h-64 flex-col rounded-3xl bg-surface-2/70 p-3">
                <div className="mb-3 flex items-center justify-between px-2 pt-1">
                  <div className="flex items-center gap-2 font-display font-bold"><col.icon className="size-4 text-muted" />{col.title}</div>
                  <Badge tone={col.tone}>{items.length}</Badge>
                </div>
                <div className="grid gap-3">
                  {items.slice(0, col.key === 'done' ? 20 : 100).map((o) => (
                    <Card key={o.id} className={cx('!p-4', o.status === 'pending' && 'ring-2 ring-warning/40')}>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-display text-xl font-extrabold">#{o.number}</div>
                          {showBranch && <div className="mt-1"><Badge tone="info">{outletName(o.outletId)}</Badge></div>}
                          <div className="mt-0.5 text-xs text-muted">{CHANNEL_LABELS[o.channel]} · {o.tableName ? `Table ${o.tableName}` : ORDER_TYPE_LABELS[o.type]}{o.customerName ? ` · ${o.customerName}` : ''}</div>
                        </div>
                        <div className="text-right text-xs text-muted"><div className="flex items-center gap-1"><Clock className="size-3" />{time(o.createdAt)}</div><div className={cx('font-bold', minutesSince(o.createdAt) > 20 && col.key === 'kitchen' && 'text-danger')}>{minutesSince(o.createdAt)} min</div></div>
                      </div>
                      <ul className="mt-3 grid gap-1 text-sm">
                        {o.items.filter((i) => i.qty > 0).map((i) => (
                          <li key={i.id} className={cx(i.kdsDone && col.key === 'kitchen' && 'text-muted line-through')}><b>{i.qty}×</b> {i.name}{(i.modifiers.length > 0 || i.note) && <span className="block pl-6 text-xs text-muted">{[...i.modifiers.map((m) => m.name), i.note].filter(Boolean).join(' · ')}</span>}</li>
                        ))}
                      </ul>
                      {o.note && <div className="mt-2 rounded-xl bg-warning-soft px-3 py-2 text-xs font-semibold text-warning">📝 {o.note}</div>}
                      <div className="mt-3 flex items-center justify-between gap-2">
                        <span className="text-sm font-bold tabular">{money(o.subtotal, currency)}</span>
                        {o.status === 'pending' && <div className="flex gap-2"><Button size="sm" variant="secondary" icon={<X className="size-4" />} onClick={() => act(o, 'reject')}>Reject</Button><Button size="sm" variant="success" icon={<Check className="size-4" />} onClick={() => act(o, 'accept')}>Accept</Button></div>}
                        {o.status === 'accepted' && <Button size="sm" variant="soft" onClick={() => act(o, 'preparing')}>Start cooking</Button>}
                        {o.status === 'preparing' && <Button size="sm" variant="success" onClick={() => act(o, 'ready')}>Mark ready</Button>}
                        {o.status === 'ready' && <Button size="sm" variant="secondary" onClick={() => act(o, 'served')}>Served</Button>}
                        {col.key === 'done' && <Badge tone={o.status === 'rejected' || o.status === 'cancelled' ? 'danger' : 'neutral'}>{o.status}</Badge>}
                      </div>
                    </Card>
                  ))}
                  {!items.length && <EmptyState title="Nothing here" />}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </>
  )
}
