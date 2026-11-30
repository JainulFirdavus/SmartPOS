'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Building2, LogIn, Plus, Search, Users } from 'lucide-react'
import { Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, Segmented, Select, Spinner, Table, useUI } from '@/components/ui'
import { api } from '@/lib/api'
import { useData } from '@/lib/hooks'
import { date, money } from '@/lib/format'
import { impersonate, subTone, useSuper } from '../session'

export default function Merchants() {
  const { token } = useSuper()
  const router = useRouter()
  const { toast } = useUI()
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<'all' | 'trial' | 'active' | 'past_due' | 'suspended'>('all')
  const { data: merchants, loading, reload } = useData<any[]>(`/identity/super/merchants?q=${encodeURIComponent(q)}`, token)
  const { data: subs, reload: reloadSubs } = useData<any[]>('/billing/super/subscriptions', token)
  const [creating, setCreating] = useState(false)
  const rows = useMemo(() => (merchants ?? []).map((m) => ({ ...m, sub: subs?.find((s) => s.merchantId === m.id) })).filter((m) => filter === 'all' || (filter === 'suspended' ? m.status === 'suspended' : m.sub?.effectiveStatus === filter)), [merchants, subs, filter])

  return (
    <>
      <PageHeader title="Restaurants" subtitle="Every customer account. Click a restaurant to manage its plan, payments and users, or log in as support with full access."
        actions={<Button icon={<Plus className="size-4" />} onClick={() => setCreating(true)}>Restaurant</Button>} />
      <Card padded={false}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4">
          <Segmented size="sm" value={filter} onChange={setFilter} options={[{ value: 'all', label: 'All' }, { value: 'trial', label: 'Trial' }, { value: 'active', label: 'Paying' }, { value: 'past_due', label: 'Past due' }, { value: 'suspended', label: 'Suspended' }]} />
          <div className="relative w-full sm:w-72"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" /><Input className="pl-9" placeholder="Name, email or slug" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        </div>
        {loading && !merchants ? <Spinner /> : rows.length ? (
          <Table head={['Restaurant', 'Plan', 'Status', 'MRR', 'Renews / trial ends', 'Usage', '']}>
            {rows.map((m) => (
              <tr key={m.id}>
                <td><Link href={`/super/merchants/${m.id}`} className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-xl bg-primary-soft font-bold text-primary">{m.name.charAt(0)}</span><span><span className="block font-semibold hover:text-primary">{m.name}</span><span className="text-xs text-muted">{m.ownerName} · {m.email}</span></span></Link></td>
                <td className="capitalize">{m.sub?.planName ?? '—'}{m.sub?.addonCount ? <span className="text-xs text-muted"> +{m.sub.addonCount}</span> : null}</td>
                <td>{m.status === 'suspended' ? <Badge tone="danger">suspended</Badge> : <Badge tone={subTone(m.sub?.effectiveStatus)}>{m.sub?.effectiveStatus?.replace('_', ' ') ?? '—'}</Badge>}</td>
                <td className="tabular">{m.sub ? money(m.sub.monthlyValue) : '—'}</td>
                <td className="text-muted">{date(m.sub?.status === 'trial' ? m.sub?.trialEndsAt : m.sub?.currentPeriodEnd)}</td>
                <td className="text-xs text-muted">{m.outletCount} outlet · <Link href={`/super/merchants/${m.id}?tab=users`} className="font-semibold text-primary hover:underline">{m.userCount} users</Link> · {m.deviceCount} devices</td>
                <td className="whitespace-nowrap text-right"><Link href={`/super/merchants/${m.id}?tab=users`}><Button size="sm" variant="ghost" icon={<Users className="size-4" />}>Users</Button></Link> <Button size="sm" variant="secondary" icon={<LogIn className="size-4" />} onClick={async () => { try { await impersonate(token, m.id, router) } catch (e) { toast((e as Error).message, 'error') } }}>Log in as</Button></td>
              </tr>
            ))}
          </Table>
        ) : <EmptyState icon={<Building2 className="size-6" />} title="No restaurants match" />}
      </Card>
      {creating && <CreateMerchant onClose={() => setCreating(false)} onCreated={(id) => { setCreating(false); void reload(); void reloadSubs(); router.push(`/super/merchants/${id}`) }} />}
    </>
  )
}

function CreateMerchant({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const { token } = useSuper()
  const { toast } = useUI()
  const { data: catalog } = useData<any>('/billing/super/catalog', token)
  const [f, setF] = useState({ restaurantName: '', ownerName: '', email: '', password: '', phone: '', address: '', planCode: 'lite', cycle: 'monthly', status: 'trial' })
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }))
  const save = async () => {
    setBusy(true)
    try {
      const r = await api<{ merchant: { id: string } }>('/identity/super/merchants', { body: f, token })
      toast(`${f.restaurantName} created`)
      onCreated(r.merchant.id)
    } catch (e) {
      toast((e as Error).message, 'error')
      setBusy(false)
    }
  }
  return (
    <Modal open onClose={onClose} size="lg" title="New restaurant" subtitle="Creates the account, first outlet, owner login and subscription." footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save}>Create restaurant</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Restaurant name"><Input value={f.restaurantName} onChange={set('restaurantName')} autoFocus /></Field>
        <Field label="Phone"><Input value={f.phone} onChange={set('phone')} /></Field>
        <Field label="Owner name"><Input value={f.ownerName} onChange={set('ownerName')} /></Field>
        <Field label="Owner email (login)"><Input type="email" value={f.email} onChange={set('email')} /></Field>
        <Field label="Temporary password" hint="At least 8 characters — share it with the owner"><Input value={f.password} onChange={set('password')} /></Field>
        <Field label="Address"><Input value={f.address} onChange={set('address')} /></Field>
        <Field label="Plan"><Select value={f.planCode} onChange={set('planCode')}>{catalog?.plans?.map((p: any) => <option key={p.code} value={p.code}>{p.name} — {money(p.monthlyPrice, p.currency)}/mo</option>)}</Select></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Billing"><Select value={f.cycle} onChange={set('cycle')}><option value="monthly">Monthly</option><option value="yearly">Yearly</option></Select></Field>
          <Field label="Start as"><Select value={f.status} onChange={set('status')}><option value="trial">30-day trial</option><option value="active">Active (paid)</option></Select></Field>
        </div>
      </div>
    </Modal>
  )
}
