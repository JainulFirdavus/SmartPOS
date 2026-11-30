'use client'

import { use, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Ban, CircleCheck, CreditCard, KeyRound, LogIn, Save } from 'lucide-react'
import { FEATURES, LIMIT_LABELS, ROLE_LABELS, type FeatureKey, type Limits, type Role } from '@rp/common/features'
import { Badge, Button, Card, CardHeader, Field, Input, Modal, PageHeader, Select, Spinner, Table, Tabs, Textarea, Toggle, useUI } from '@/components/ui'
import { api } from '@/lib/api'
import { useData } from '@/lib/hooks'
import { ago, date, dateTime, money } from '@/lib/format'
import { impersonate, subTone, useSuper } from '../../session'

type Tab = 'subscription' | 'users' | 'devices' | 'activity'

export default function MerchantDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const { token } = useSuper()
  const router = useRouter()
  const { toast, confirm } = useUI()
  const { data: m, reload } = useData<any>(`/identity/super/merchants/${id}`, token)
  const { data: s, reload: reloadSub } = useData<any>(`/billing/super/subscriptions/${id}`, token)
  const { data: catalog } = useData<any>('/billing/super/catalog', token)
  const [tab, setTab] = useState<Tab>('subscription')
  const [paying, setPaying] = useState(false)
  const [notes, setNotes] = useState('')
  useEffect(() => { if (m) setNotes(m.merchant.notes ?? '') }, [m])
  if (!m || !s || !catalog) return <Spinner />
  const merchant = m.merchant

  const setStatus = async (status: 'active' | 'suspended') => {
    if (status === 'suspended' && !(await confirm({ title: `Suspend ${merchant.name}?`, message: 'Their POS, QR menu and kiosk stop working until you reactivate the account.', danger: true, confirmLabel: 'Suspend' }))) return
    await api(`/identity/super/merchants/${id}`, { method: 'PATCH', body: { status }, token })
    toast(status === 'suspended' ? 'Restaurant suspended' : 'Restaurant reactivated')
    void reload()
    void reloadSub()
  }

  return (
    <>
      <PageHeader eyebrow={<a href="/super/merchants" className="hover:underline">Restaurants</a>} title={merchant.name}
        subtitle={<span className="flex flex-wrap items-center gap-2">{merchant.email} · /{merchant.slug} · joined {date(merchant.createdAt)} <Badge tone={merchant.status === 'active' ? 'success' : 'danger'}>{merchant.status}</Badge><Badge tone={subTone(s.subscription.status)}>{s.entitlements.planName} · {s.subscription.status.replace('_', ' ')}</Badge></span>}
        actions={<>
          {merchant.status === 'active' ? <Button variant="secondary" icon={<Ban className="size-4" />} onClick={() => void setStatus('suspended')}>Suspend</Button> : <Button variant="success" icon={<CircleCheck className="size-4" />} onClick={() => void setStatus('active')}>Reactivate</Button>}
          <Button variant="secondary" icon={<CreditCard className="size-4" />} onClick={() => setPaying(true)}>Record payment</Button>
          <Button icon={<LogIn className="size-4" />} onClick={() => impersonate(token, id, router).catch((e) => toast(e.message, 'error'))}>Log in as</Button>
        </>} />
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Card className="!p-4"><div className="text-xs text-muted">Monthly value</div><div className="font-display text-2xl font-extrabold">{money(s.subscription.monthlyValue)}</div></Card>
        <Card className="!p-4"><div className="text-xs text-muted">{s.subscription.status === 'trial' ? 'Trial ends' : 'Paid until'}</div><div className="font-display text-2xl font-extrabold">{date(s.subscription.status === 'trial' ? s.subscription.trialEndsAt : s.subscription.currentPeriodEnd)}</div></Card>
        <Card className="!p-4"><div className="text-xs text-muted">Outlets / users</div><div className="font-display text-2xl font-extrabold">{m.outlets.length} / {m.users.length}</div></Card>
        <Card className="!p-4"><div className="text-xs text-muted">Devices</div><div className="font-display text-2xl font-extrabold">{m.devices.filter((d: any) => d.isActive).length}</div></Card>
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'subscription', label: 'Subscription & features' }, { value: 'users', label: 'Users', count: m.users.length }, { value: 'devices', label: 'Devices & outlets', count: m.devices.length }, { value: 'activity', label: 'Activity' }]} />
      {tab === 'subscription' && <SubscriptionEditor id={id} data={s} catalog={catalog} onSaved={() => { void reloadSub() }} />}
      {tab === 'users' && <Card padded={false}><Table head={['User', 'Role', 'Sign-in', 'Last login', '']}>{m.users.map((u: any) => <UserRow key={u.id} u={u} token={token} onChanged={() => void reload()} />)}</Table></Card>}
      {tab === 'devices' && <div className="grid gap-6">
        <Card padded={false}><Table head={['Device', 'Type', 'Outlet', 'Last seen', 'Status']}>{m.devices.map((d: any) => <tr key={d.id}><td className="font-semibold">{d.name}</td><td>{d.type}</td><td>{d.outletName}</td><td className="text-muted">{d.lastSeenAt ? ago(d.lastSeenAt) : 'never'}</td><td><Badge tone={d.isActive ? 'success' : 'neutral'}>{d.isActive ? 'active' : 'off'}</Badge></td></tr>)}</Table></Card>
        <Card><CardHeader title="Outlets" />{m.outlets.map((o: any) => <div key={o.id} className="flex justify-between border-b border-line py-2 text-sm last:border-0"><span className="font-semibold">{o.name}</span><span className="text-muted">{o.address ?? '—'}</span></div>)}</Card>
      </div>}
      {tab === 'activity' && <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <Card padded={false}><Table head={['When', 'Who', 'What']}>{m.audit.map((a: any) => <tr key={a.id}><td className="whitespace-nowrap text-muted">{dateTime(a.createdAt)}</td><td>{a.actorName}</td><td>{a.action} <span className="text-muted">{a.target}</span></td></tr>)}</Table></Card>
        <Card><CardHeader title="Internal notes" subtitle="Only visible to super admins" /><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} className="min-h-40" /><Button className="mt-3" size="sm" onClick={async () => { await api(`/identity/super/merchants/${id}`, { method: 'PATCH', body: { notes }, token }); toast('Notes saved') }}>Save notes</Button></Card>
      </div>}
      {paying && <PaymentModal id={id} sub={s.subscription} onClose={() => setPaying(false)} onDone={() => { setPaying(false); void reloadSub() }} />}
    </>
  )
}

function SubscriptionEditor({ id, data, catalog, onSaved }: { id: string; data: any; catalog: any; onSaved: () => void }) {
  const { token } = useSuper()
  const { toast } = useUI()
  const sub = data.subscription
  const toDate = (d?: string | null) => (d ? new Date(d).toISOString().slice(0, 10) : '')
  const [f, setF] = useState({ planCode: sub.planCode, cycle: sub.cycle, status: sub.status, trialEndsAt: toDate(sub.trialEndsAt), currentPeriodEnd: toDate(sub.currentPeriodEnd), graceDays: sub.graceDays, customPrice: sub.customPrice ?? '', notes: sub.notes ?? '' })
  const [add, setAdd] = useState<FeatureKey[]>(sub.featuresAdd ?? [])
  const [remove, setRemove] = useState<FeatureKey[]>(sub.featuresRemove ?? [])
  const [limits, setLimits] = useState<Partial<Limits>>(sub.limitsOverride ?? {})
  const [addons, setAddons] = useState<Record<string, number>>(Object.fromEntries(data.addons.map((a: any) => [a.addonCode, a.quantity])))
  const [busy, setBusy] = useState(false)
  const plan = catalog.plans.find((p: any) => p.code === f.planCode)
  const save = async () => {
    setBusy(true)
    try {
      await api(`/billing/super/subscriptions/${id}`, { method: 'PATCH', token, body: {
        planCode: f.planCode, cycle: f.cycle, status: f.status, graceDays: Number(f.graceDays), notes: f.notes || null,
        trialEndsAt: f.trialEndsAt ? `${f.trialEndsAt}T23:59:59` : null, currentPeriodEnd: f.currentPeriodEnd ? `${f.currentPeriodEnd}T23:59:59` : null,
        customPrice: f.customPrice === '' ? null : Number(f.customPrice), featuresAdd: add, featuresRemove: remove,
        limitsOverride: Object.fromEntries(Object.entries(limits).filter(([, v]) => v !== undefined && v !== null && String(v) !== '').map(([k, v]) => [k, Number(v)])),
        addons: Object.entries(addons).filter(([, q]) => q > 0).map(([code, quantity]) => ({ code, quantity })),
      } })
      toast('Subscription saved — the restaurant sees it immediately')
      onSaved()
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setBusy(false)
    }
  }
  const featureState = (k: FeatureKey) => (remove.includes(k) ? 'off' : add.includes(k) ? 'on' : plan?.features.includes(k) ? 'plan' : 'none')
  const cycleFeature = (k: FeatureKey) => {
    const st = featureState(k)
    if (st === 'plan') { setRemove([...remove, k]); return }
    if (st === 'off') { setRemove(remove.filter((x) => x !== k)); return }
    if (st === 'none') { setAdd([...add, k]); return }
    setAdd(add.filter((x) => x !== k))
  }
  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_1fr]">
      <Card>
        <CardHeader title="Plan & status" action={<Button loading={busy} icon={<Save className="size-4" />} onClick={save}>Save</Button>} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Plan"><Select value={f.planCode} onChange={(e) => setF({ ...f, planCode: e.target.value })}>{catalog.plans.map((p: any) => <option key={p.code} value={p.code}>{p.name}</option>)}</Select></Field>
          <Field label="Billing cycle"><Select value={f.cycle} onChange={(e) => setF({ ...f, cycle: e.target.value })}><option value="monthly">Monthly</option><option value="yearly">Yearly</option></Select></Field>
          <Field label="Status"><Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>{['trial', 'active', 'past_due', 'suspended', 'cancelled'].map((x) => <option key={x} value={x}>{x.replace('_', ' ')}</option>)}</Select></Field>
          <Field label="Custom monthly price" hint="Empty = plan price"><Input type="number" step="0.01" value={f.customPrice} onChange={(e) => setF({ ...f, customPrice: e.target.value })} /></Field>
          <Field label="Trial ends"><Input type="date" value={f.trialEndsAt} onChange={(e) => setF({ ...f, trialEndsAt: e.target.value })} /></Field>
          <Field label="Paid until"><Input type="date" value={f.currentPeriodEnd} onChange={(e) => setF({ ...f, currentPeriodEnd: e.target.value })} /></Field>
          <Field label="Grace days after due date"><Input type="number" min={0} max={60} value={f.graceDays} onChange={(e) => setF({ ...f, graceDays: Number(e.target.value) })} /></Field>
          <Field label="Notes"><Input value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
        </div>
        <div className="mt-6 text-sm font-bold">Add-ons</div>
        <div className="mt-2 grid gap-2">{catalog.addons.map((a: any) => <div key={a.code} className="flex items-center justify-between rounded-xl bg-surface-2 px-4 py-2 text-sm"><span>{a.name} <span className="text-muted">· {money(a.monthlyPrice)}/mo</span></span><Input type="number" min={0} max={a.perUnit ? 99 : 1} className="!h-9 w-20" value={addons[a.code] ?? 0} onChange={(e) => setAddons({ ...addons, [a.code]: Number(e.target.value) })} /></div>)}</div>
      </Card>
      <Card>
        <CardHeader title="Features & limits" subtitle="Tap a feature to override the plan for this restaurant only" />
        <div className="grid gap-1.5 sm:grid-cols-2">
          {FEATURES.map((ft) => {
            const st = featureState(ft.key)
            return <button key={ft.key} onClick={() => cycleFeature(ft.key)} className="flex items-center justify-between gap-2 rounded-xl border border-line px-3 py-2 text-left text-sm hover:bg-surface-2"><span>{ft.label}</span><Badge tone={st === 'plan' ? 'success' : st === 'on' ? 'primary' : st === 'off' ? 'danger' : 'neutral'}>{st === 'plan' ? 'in plan' : st === 'on' ? 'added' : st === 'off' ? 'removed' : '—'}</Badge></button>
          })}
        </div>
        <div className="mt-6 text-sm font-bold">Limit overrides <span className="font-normal text-muted">(empty = plan + add-ons, -1 = unlimited)</span></div>
        <div className="mt-2 grid gap-3 sm:grid-cols-3">{(Object.keys(LIMIT_LABELS) as (keyof Limits)[]).map((k) => <Field key={k} label={LIMIT_LABELS[k]}><Input type="number" min={-1} placeholder={String(data.entitlements.limits[k])} value={limits[k] ?? ''} onChange={(e) => setLimits({ ...limits, [k]: e.target.value === '' ? undefined : Number(e.target.value) })} /></Field>)}</div>
        <div className="mt-6 text-sm font-bold">Payments</div>
        <div className="mt-2 grid gap-1 text-sm">{data.payments.length ? data.payments.map((p: any) => <div key={p.id} className="flex justify-between border-b border-line py-1.5"><span>{date(p.paidAt)} · {p.method.replace('_', ' ')}{p.reference ? ` · ${p.reference}` : ''}</span><b>{money(p.amount, p.currency)}</b></div>) : <span className="text-muted">No payments yet</span>}</div>
      </Card>
    </div>
  )
}

function UserRow({ u, token, onChanged }: { u: any; token: string; onChanged: () => void }) {
  const { toast } = useUI()
  const [reset, setReset] = useState(false)
  const [pw, setPw] = useState('')
  return (
    <tr>
      <td><div className="font-semibold">{u.name}</div><div className="text-xs text-muted">{u.email ?? '—'}</div></td>
      <td><Badge>{ROLE_LABELS[u.role as Role]}</Badge></td>
      <td className="text-sm">{u.hasPin ? 'PIN ' : ''}{u.hasPassword ? 'Password' : ''}</td>
      <td className="text-muted">{u.lastLoginAt ? ago(u.lastLoginAt) : 'never'}</td>
      <td className="whitespace-nowrap text-right">
        <Toggle checked={u.isActive} onChange={async (v) => { try { await api(`/identity/super/users/${u.id}`, { method: 'PATCH', body: { isActive: v }, token }); onChanged() } catch (e) { toast((e as Error).message, 'error') } }} />
        {u.hasPassword && <Button size="xs" variant="ghost" icon={<KeyRound className="size-3.5" />} onClick={() => setReset(true)}>Reset password</Button>}
        <Modal open={reset} onClose={() => setReset(false)} size="sm" title={`New password for ${u.name}`} footer={<Button disabled={pw.length < 8} onClick={async () => { try { await api(`/identity/super/users/${u.id}`, { method: 'PATCH', body: { password: pw }, token }); toast('Password changed'); setReset(false); setPw('') } catch (e) { toast((e as Error).message, 'error') } }}>Save</Button>}>
          <Field label="New password" hint="At least 8 characters"><Input value={pw} onChange={(e) => setPw(e.target.value)} autoFocus /></Field>
        </Modal>
      </td>
    </tr>
  )
}

function PaymentModal({ id, sub, onClose, onDone }: { id: string; sub: any; onClose: () => void; onDone: () => void }) {
  const { token } = useSuper()
  const { toast } = useUI()
  const [f, setF] = useState({ amount: '', method: 'bank_transfer', reference: '', notes: '', months: sub.cycle === 'yearly' ? 12 : 1 })
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    try {
      await api(`/billing/super/subscriptions/${id}/payments`, { token, body: { amount: f.amount === '' ? undefined : Number(f.amount), method: f.method, reference: f.reference || undefined, notes: f.notes || undefined, months: Number(f.months) } })
      toast('Payment recorded — subscription extended')
      onDone()
    } catch (e) {
      toast((e as Error).message, 'error')
      setBusy(false)
    }
  }
  return (
    <Modal open onClose={onClose} title="Record payment" subtitle={`Extends the paid period from ${date(sub.currentPeriodEnd && new Date(sub.currentPeriodEnd) > new Date() ? sub.currentPeriodEnd : new Date().toISOString())}`} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save}>Record payment</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Amount" hint={`Empty = ${money(sub.monthlyValue * f.months)}`}><Input type="number" step="0.01" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
        <Field label="Months"><Input type="number" min={1} max={36} value={f.months} onChange={(e) => setF({ ...f, months: Number(e.target.value) })} /></Field>
        <Field label="Method"><Select value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>{['bank_transfer', 'cash', 'card', 'online', 'other'].map((m) => <option key={m} value={m}>{m.replace('_', ' ')}</option>)}</Select></Field>
        <Field label="Reference"><Input value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} /></Field>
        <Field label="Notes" className="sm:col-span-2"><Input value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
      </div>
    </Modal>
  )
}
