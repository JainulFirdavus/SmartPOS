'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { Badge, Button, Card, EmptyState, PageHeader, Select, Spinner, Table, Tabs, useUI } from '@/components/ui'
import { api } from '@/lib/api'
import { useData } from '@/lib/hooks'
import { date, dateTime, money } from '@/lib/format'
import { useSuper } from '../session'

export default function SuperBilling() {
  const { token } = useSuper()
  const { toast } = useUI()
  const [tab, setTab] = useState<'requests' | 'payments' | 'leads'>('requests')
  const { data: requests, reload: reloadReq } = useData<any[]>('/billing/super/requests', token)
  const { data: payments } = useData<any[]>('/billing/super/payments', token)
  const { data: leads, reload: reloadLeads } = useData<any[]>('/billing/super/leads', token)
  const { data: merchants } = useData<any[]>('/identity/super/merchants', token)
  const name = useMemo(() => Object.fromEntries((merchants ?? []).map((m) => [m.id, m.name])), [merchants])
  const total = (payments ?? []).reduce((s, p) => s + Number(p.amount), 0)

  const resolve = async (id: string, status: 'done' | 'declined', apply: boolean) => {
    try {
      await api(`/billing/super/requests/${id}`, { method: 'PATCH', body: { status, apply }, token })
      toast(apply ? 'Change applied' : status === 'done' ? 'Marked done' : 'Declined')
      void reloadReq()
    } catch (e) { toast((e as Error).message, 'error') }
  }

  return (
    <>
      <PageHeader title="Billing & requests" subtitle="Plan change requests from restaurants, recorded payments and demo leads from the pricing page." />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'requests', label: 'Change requests', count: requests?.filter((r) => r.status === 'open').length }, { value: 'payments', label: 'Payments', count: payments?.length }, { value: 'leads', label: 'Demo leads', count: leads?.filter((l) => l.status === 'new').length }]} />
      {tab === 'requests' && <Card padded={false}>{!requests ? <Spinner /> : requests.length ? (
        <Table head={['Requested', 'Restaurant', 'Change', 'Message', 'Status', '']}>
          {requests.map((r) => <tr key={r.id}>
            <td className="whitespace-nowrap text-muted">{dateTime(r.createdAt)}</td>
            <td><Link href={`/super/merchants/${r.merchantId}`} className="font-semibold hover:text-primary">{name[r.merchantId] ?? r.merchantId.slice(0, 8)}</Link><div className="text-xs text-muted">{r.requestedBy}</div></td>
            <td className="text-sm">{r.planCode && <Badge tone="primary">→ {r.planCode} {r.cycle ?? ''}</Badge>} {r.addons?.map((a: any) => <Badge key={a.code}>{a.code} × {a.quantity}</Badge>)}</td>
            <td className="max-w-xs truncate text-sm text-muted">{r.message ?? '—'}</td>
            <td><Badge tone={r.status === 'open' ? 'warning' : r.status === 'done' ? 'success' : 'neutral'}>{r.status}</Badge></td>
            <td className="whitespace-nowrap text-right">{r.status === 'open' && <><Button size="sm" variant="secondary" onClick={() => resolve(r.id, 'declined', false)}>Decline</Button> <Button size="sm" onClick={() => resolve(r.id, 'done', true)}>Apply change</Button></>}</td>
          </tr>)}
        </Table>
      ) : <EmptyState title="No requests" />}</Card>}
      {tab === 'payments' && <Card padded={false}>
        <div className="border-b border-line p-4 text-sm">Total recorded: <b>{money(total)}</b></div>
        {!payments ? <Spinner /> : payments.length ? <Table head={['Paid', 'Restaurant', 'Amount', 'Method', 'Period', 'Reference', 'By']}>{payments.map((p) => <tr key={p.id}><td>{date(p.paidAt)}</td><td><Link href={`/super/merchants/${p.merchantId}`} className="font-semibold hover:text-primary">{name[p.merchantId] ?? '—'}</Link></td><td className="font-bold">{money(p.amount, p.currency)}</td><td className="capitalize">{p.method.replace('_', ' ')}</td><td className="text-muted">{date(p.periodStart)} → {date(p.periodEnd)}</td><td>{p.reference ?? '—'}</td><td className="text-muted">{p.recordedBy}</td></tr>)}</Table> : <EmptyState title="No payments yet" />}
      </Card>}
      {tab === 'leads' && <Card padded={false}>{!leads ? <Spinner /> : leads.length ? (
        <Table head={['When', 'Contact', 'Restaurant', 'Interest', 'Message', 'Status']}>
          {leads.map((l) => <tr key={l.id}>
            <td className="whitespace-nowrap text-muted">{dateTime(l.createdAt)}</td>
            <td><div className="font-semibold">{l.name}</div><div className="text-xs text-muted">{l.phone}{l.email ? ` · ${l.email}` : ''}</div></td>
            <td>{l.restaurantName ?? '—'}<div className="text-xs text-muted">{l.area}</div></td>
            <td className="capitalize">{l.planCode ?? '—'}</td>
            <td className="max-w-xs truncate text-sm text-muted">{l.message}</td>
            <td><Select className="!h-9 w-32" value={l.status} onChange={async (e) => { await api(`/billing/super/leads/${l.id}`, { method: 'PATCH', body: { status: e.target.value }, token }); void reloadLeads() }}>{['new', 'contacted', 'won', 'lost'].map((s) => <option key={s}>{s}</option>)}</Select></td>
          </tr>)}
        </Table>
      ) : <EmptyState title="No leads yet" />}</Card>}
    </>
  )
}
