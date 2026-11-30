'use client'

import { useState } from 'react'
import { Heart, MessageSquare, Search, Star } from 'lucide-react'
import { Badge, Card, EmptyState, Input, PageHeader, Spinner, Stat, Table, Tabs, UpgradeNotice } from '@/components/ui'
import { useData } from '@/lib/hooks'
import { ago, money } from '@/lib/format'
import { useAdmin } from '../session'

export default function Customers() {
  const { token, has, currency } = useAdmin()
  const [tab, setTab] = useState<'customers' | 'feedback'>('customers')
  const [q, setQ] = useState('')
  const enabled = has('crm')
  const { data, loading } = useData<any[]>(enabled ? `/orders/customers?q=${encodeURIComponent(q)}` : null, token)
  const { data: fb } = useData<any>(enabled ? '/orders/feedback' : null, token)
  if (!enabled) return <><PageHeader title="Customers & loyalty" /><UpgradeNotice feature="Customers & loyalty" message="The Connect Premium add-on collects customers from QR orders and the POS, gives loyalty points on every bill and asks guests for feedback after the meal." /></>
  return (
    <>
      <PageHeader title="Customers & loyalty" subtitle="Guests who left their phone number on a QR order or at the counter. They earn points on every paid bill." />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="Customers" value={data?.length ?? '—'} icon={<Heart className="size-5" />} />
        <Stat label="Average rating" value={fb ? `${fb.average.toFixed(1)} ★` : '—'} hint={`${fb?.count ?? 0} reviews`} icon={<Star className="size-5" />} tone="warning" />
        <Stat label="Points outstanding" value={(data ?? []).reduce((s, c) => s + c.points, 0)} icon={<MessageSquare className="size-5" />} tone="info" />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'customers', label: 'Customers', count: data?.length }, { value: 'feedback', label: 'Feedback', count: fb?.count }]} />
      {tab === 'customers' ? (
        <Card padded={false}>
          <div className="border-b border-line p-4"><div className="relative max-w-sm"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" /><Input className="pl-9" placeholder="Name or phone" value={q} onChange={(e) => setQ(e.target.value)} /></div></div>
          {loading && !data ? <Spinner /> : data?.length ? (
            <Table head={['Customer', 'Phone', 'Visits', 'Spent', 'Points', 'Last visit']}>
              {data.map((c) => <tr key={c.id}><td className="font-semibold">{c.name || 'Guest'}</td><td>{c.phone}</td><td>{c.visits}</td><td className="tabular">{money(c.totalSpent, currency)}</td><td><Badge tone="primary">{c.points}</Badge></td><td className="text-muted">{c.lastVisitAt ? ago(c.lastVisitAt) : '—'}</td></tr>)}
            </Table>
          ) : <EmptyState icon={<Heart className="size-6" />} title="No customers yet">Guests appear here after they order with a phone number.</EmptyState>}
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {fb?.items?.length ? fb.items.map((f: any) => (
            <Card key={f.id}>
              <div className="flex items-center justify-between"><span className="text-lg text-amber-500">{'★'.repeat(f.rating)}<span className="text-line">{'★'.repeat(5 - f.rating)}</span></span><span className="text-xs text-muted">{ago(f.createdAt)}</span></div>
              <p className="mt-2 text-sm">{f.comment || <span className="text-muted">No comment</span>}</p>
              <div className="mt-3 text-xs text-muted">{f.customerName || 'Guest'} · order #{f.orderNumber}{f.tableName ? ` · ${f.tableName}` : ''}</div>
            </Card>
          )) : <Card className="md:col-span-3"><EmptyState title="No feedback yet">After their meal, guests can rate it from the order page.</EmptyState></Card>}
        </div>
      )}
    </>
  )
}
