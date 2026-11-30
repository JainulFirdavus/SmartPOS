'use client'

import { useState } from 'react'
import { Check, CreditCard, Sparkles } from 'lucide-react'
import { FEATURES, LIMIT_LABELS, type Limits } from '@rp/common/features'
import { Badge, Button, Card, CardHeader, Field, Modal, PageHeader, Segmented, Spinner, Table, Textarea, useUI } from '@/components/ui'
import { api } from '@/lib/api'
import { useData } from '@/lib/hooks'
import { cx, date, money } from '@/lib/format'
import { useAdmin } from '../session'

type Plan = { code: string; name: string; tagline: string; monthlyPrice: number; yearlyPrice: number; currency: string; features: string[]; limits: Limits; highlight: boolean }
type Addon = { code: string; name: string; description: string; monthlyPrice: number; currency: string; perUnit: boolean }

export default function Billing() {
  const { token, ent, refresh, me } = useAdmin()
  const { toast } = useUI()
  const { data: catalog } = useData<{ plans: Plan[]; addons: Addon[] }>('/billing/plans', token)
  const { data: my, reload } = useData<any>('/billing/my', token)
  const [cycle, setCycle] = useState<'monthly' | 'yearly'>('monthly')
  const [change, setChange] = useState<{ plan?: Plan; addon?: Addon } | null>(null)
  if (!catalog || !my) return <Spinner />
  const sub = my.subscription
  const isOwner = me.user.role === 'owner' || !!me.impersonating
  const trial = sub.status === 'trial'

  return (
    <>
      <PageHeader title="Plan & billing" subtitle={trial ? `You are on a free trial of ${ent.planName} until ${date(sub.trialEndsAt)}. Switch plans freely during the trial.` : 'Your subscription, add-ons and payments.'} />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="text-xs font-bold uppercase tracking-wide text-muted">Current plan</div>
              <div className="mt-1 flex items-center gap-2 font-display text-3xl font-extrabold">{ent.planName}<Badge tone={ent.active ? (trial ? 'warning' : 'success') : 'danger'}>{trial ? 'Free trial' : ent.status.replace('_', ' ')}</Badge></div>
              <div className="mt-1 text-sm text-muted">{money(sub.monthlyValue, catalog.plans[0]?.currency)} / month value · billed {sub.cycle} · {trial ? `trial ends ${date(sub.trialEndsAt)}` : sub.currentPeriodEnd ? `paid until ${date(sub.currentPeriodEnd)}` : ''}</div>
            </div>
            <CreditCard className="size-10 text-primary" />
          </div>
          <div className="mt-6 grid gap-3 sm:grid-cols-5">
            {(Object.keys(LIMIT_LABELS) as (keyof Limits)[]).map((k) => <div key={k} className="rounded-2xl bg-surface-2 p-3"><div className="text-[11px] font-semibold text-muted">{LIMIT_LABELS[k]}</div><div className="font-display text-xl font-extrabold">{ent.limits[k] === -1 ? '∞' : ent.limits[k]}</div></div>)}
          </div>
          <div className="mt-5 flex flex-wrap gap-1.5">{ent.features.map((f) => <Badge key={f} tone="success"><Check className="size-3" />{FEATURES.find((x) => x.key === f)?.label}</Badge>)}</div>
        </Card>
        <Card>
          <CardHeader title="Add-ons" />
          {my.addons.length ? my.addons.map((a: any) => <div key={a.addonCode} className="flex justify-between border-b border-line py-2 text-sm last:border-0"><span>{a.name}{a.quantity > 1 ? ` × ${a.quantity}` : ''}</span><span className="font-semibold">{money(a.monthlyPrice * a.quantity)}</span></div>) : <p className="text-sm text-muted">No add-ons yet.</p>}
          {my.requests.filter((r: any) => r.status === 'open').length > 0 && <div className="mt-4 rounded-2xl bg-warning-soft p-3 text-sm text-warning">A change request is waiting for confirmation by our team.</div>}
        </Card>
      </div>

      <div className="mt-10 flex flex-wrap items-end justify-between gap-4">
        <h2 className="font-display text-xl font-bold">Plans</h2>
        <Segmented value={cycle} onChange={setCycle} options={[{ value: 'monthly', label: 'Monthly' }, { value: 'yearly', label: 'Yearly · 2 months free' }]} />
      </div>
      <div className="mt-4 grid gap-5 lg:grid-cols-3">
        {catalog.plans.map((p) => {
          const current = p.code === ent.planCode
          return (
            <Card key={p.code} className={cx('relative flex flex-col', p.highlight && 'border-primary', current && 'ring-4 ring-primary/15')}>
              {p.highlight && <span className="absolute -top-3 left-6 inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-0.5 text-xs font-bold text-white"><Sparkles className="size-3" />Most popular</span>}
              <div className="font-display text-xl font-extrabold">{p.name}</div>
              <div className="text-sm text-muted">{p.tagline}</div>
              <div className="my-4 font-display text-3xl font-extrabold">{money(cycle === 'monthly' ? p.monthlyPrice : p.yearlyPrice / 12, p.currency)}<span className="text-sm font-medium text-muted"> / month</span></div>
              <ul className="mb-5 grid flex-1 gap-1.5 text-sm">{p.features.slice(0, 14).map((f) => <li key={f} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-primary" />{FEATURES.find((x) => x.key === f)?.label}</li>)}</ul>
              <Button variant={current ? 'secondary' : p.highlight ? 'primary' : 'soft'} disabled={(current && sub.cycle === cycle) || !isOwner} onClick={() => setChange({ plan: p })}>{current ? (sub.cycle === cycle ? 'Current plan' : `Switch to ${cycle}`) : trial ? `Switch to ${p.name}` : `Request ${p.name}`}</Button>
            </Card>
          )
        })}
      </div>

      <h2 className="mt-10 font-display text-xl font-bold">Add-ons</h2>
      <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {catalog.addons.map((a) => {
          const have = my.addons.find((x: any) => x.addonCode === a.code)
          return (
            <Card key={a.code} className="flex flex-col">
              <div className="flex items-start justify-between gap-2"><div className="font-display text-lg font-bold">{a.name}</div>{have && <Badge tone="success">Active{have.quantity > 1 ? ` × ${have.quantity}` : ''}</Badge>}</div>
              <p className="mt-1 flex-1 text-sm text-muted">{a.description}</p>
              <div className="mt-4 flex items-center justify-between"><span className="font-bold">{money(a.monthlyPrice, a.currency)}<span className="text-sm font-normal text-muted"> / mo{a.perUnit ? ' each' : ''}</span></span><Button size="sm" variant="soft" disabled={!isOwner || (have && !a.perUnit)} onClick={() => setChange({ addon: a })}>{have && a.perUnit ? 'Add one more' : 'Add'}</Button></div>
            </Card>
          )
        })}
      </div>

      <Card className="mt-10" padded={false}>
        <div className="p-5 pb-0"><CardHeader title="Payment history" /></div>
        {my.payments.length ? <Table head={['Paid on', 'Amount', 'Method', 'Period', 'Reference']}>{my.payments.map((p: any) => <tr key={p.id}><td>{date(p.paidAt)}</td><td className="font-bold">{money(p.amount, p.currency)}</td><td className="capitalize">{p.method.replace('_', ' ')}</td><td className="text-muted">{date(p.periodStart)} → {date(p.periodEnd)}</td><td className="text-muted">{p.reference ?? '—'}</td></tr>)}</Table> : <p className="px-5 pb-5 text-sm text-muted">No payments yet. To pay, use bank transfer to the account on your invoice and our team will confirm it here.</p>}
      </Card>

      {change && <ChangeModal plan={change.plan} addon={change.addon} cycle={cycle} trial={trial} current={my.addons} onClose={() => setChange(null)} onDone={async (applied) => { setChange(null); toast(applied ? 'Plan updated' : 'Request sent — we will confirm shortly'); await reload(); await refresh() }} token={token} />}
    </>
  )
}

function ChangeModal({ plan, addon, cycle, trial, current, onClose, onDone, token }: { plan?: Plan; addon?: Addon; cycle: string; trial: boolean; current: any[]; onClose: () => void; onDone: (applied: boolean) => void; token: string }) {
  const { toast } = useUI()
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async () => {
    setBusy(true)
    try {
      const addons = addon ? [...current.filter((a) => a.addonCode !== addon.code).map((a) => ({ code: a.addonCode, quantity: a.quantity })), { code: addon.code, quantity: (current.find((a) => a.addonCode === addon.code)?.quantity ?? 0) + 1 }] : undefined
      const r = await api<{ applied: boolean }>('/billing/my/change', { body: { planCode: plan?.code, cycle: plan ? cycle : undefined, addons, message: message || undefined }, token })
      onDone(r.applied)
    } catch (e) {
      toast((e as Error).message, 'error')
      setBusy(false)
    }
  }
  return (
    <Modal open onClose={onClose} size="sm" title={plan ? `Switch to ${plan.name}` : `Add ${addon?.name}`} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={submit}>{trial ? 'Switch now' : 'Send request'}</Button></>}>
      <p className="text-sm text-muted">{trial ? 'You are on a free trial, so this takes effect immediately and nothing is charged until the trial ends.' : 'We will confirm the change and send you the new amount. Your current features keep working meanwhile.'}</p>
      {!trial && <Field label="Message (optional)" className="mt-4"><Textarea value={message} onChange={(e) => setMessage(e.target.value)} /></Field>}
    </Modal>
  )
}
