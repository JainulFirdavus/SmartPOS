'use client'

import { Fragment, useEffect, useState } from 'react'
import { Plus, Save, Sparkles } from 'lucide-react'
import { FEATURES, LIMIT_LABELS, type FeatureKey, type Limits } from '@rp/common/features'
import { Badge, Button, Card, CardHeader, Field, Input, Modal, PageHeader, Spinner, Textarea, Toggle, useUI } from '@/components/ui'
import { api } from '@/lib/api'
import { useData } from '@/lib/hooks'
import { useSuper } from '../session'

type Plan = { code: string; name: string; tagline: string; monthlyPrice: number; yearlyPrice: number; currency: string; features: FeatureKey[]; limits: Limits; highlight: boolean; isPublic: boolean; sortOrder: number }
type Addon = { code: string; name: string; description: string; monthlyPrice: number; currency: string; features: FeatureKey[]; limitsDelta: Partial<Limits>; perUnit: boolean; isPublic: boolean; sortOrder: number }

/** Edit plans, prices, the feature matrix and add-ons. The public pricing page and every restaurant's limits update immediately. */
export default function PlansEditor() {
  const { token } = useSuper()
  const { toast } = useUI()
  const { data, reload } = useData<{ plans: Plan[]; addons: Addon[] }>('/billing/super/catalog', token)
  const [plans, setPlans] = useState<Plan[]>([])
  const [addon, setAddon] = useState<Partial<Addon> | null>(null)
  const [newPlan, setNewPlan] = useState(false)
  useEffect(() => { if (data) setPlans(data.plans) }, [data])
  if (!data) return <Spinner />

  const update = (code: string, patch: Partial<Plan>) => setPlans((ps) => ps.map((p) => (p.code === code ? { ...p, ...patch } : p)))
  const toggleFeature = (code: string, f: FeatureKey) => setPlans((ps) => ps.map((p) => (p.code === code ? { ...p, features: p.features.includes(f) ? p.features.filter((x) => x !== f) : [...p.features, f] } : p)))
  const savePlan = async (p: Plan) => {
    try {
      const { code, ...body } = p
      await api(`/billing/super/plans/${code}`, { method: 'PUT', token, body: { ...body, monthlyPrice: Number(body.monthlyPrice), yearlyPrice: Number(body.yearlyPrice), sortOrder: Number(body.sortOrder), limits: Object.fromEntries(Object.entries(body.limits).map(([k, v]) => [k, Number(v)])) } })
      toast(`${p.name} saved`)
      void reload()
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }
  const groups = [...new Set(FEATURES.map((f) => f.group))]

  return (
    <>
      <PageHeader title="Plans & features" subtitle="Prices, what each plan includes and its limits. Saved changes apply to the pricing page and every restaurant on that plan right away."
        actions={<><Button variant="secondary" icon={<Plus className="size-4" />} onClick={() => setAddon({ code: '', name: '', description: '', monthlyPrice: 0, currency: 'MYR', features: [], limitsDelta: {}, perUnit: false, isPublic: true, sortOrder: 10 })}>Add-on</Button><Button icon={<Plus className="size-4" />} onClick={() => setNewPlan(true)}>Plan</Button></>} />
      <Card padded={false} className="overflow-x-auto">
        <table className="w-full min-w-[860px] text-sm">
          <thead>
            <tr className="border-b border-line">
              <th className="p-4 text-left align-bottom text-xs font-bold uppercase text-muted">Feature</th>
              {plans.map((p) => (
                <th key={p.code} className="w-56 p-4 text-left align-top">
                  <div className="flex items-center gap-2"><Input value={p.name} onChange={(e) => update(p.code, { name: e.target.value })} className="!h-9 font-display font-bold" />{p.highlight && <Sparkles className="size-4 text-primary" />}</div>
                  <div className="mt-2 grid grid-cols-2 gap-2"><Field label={<span className="text-xs">Monthly</span>}><Input type="number" className="!h-9" value={p.monthlyPrice} onChange={(e) => update(p.code, { monthlyPrice: e.target.value as never })} /></Field><Field label={<span className="text-xs">Yearly</span>}><Input type="number" className="!h-9" value={p.yearlyPrice} onChange={(e) => update(p.code, { yearlyPrice: e.target.value as never })} /></Field></div>
                  <Textarea value={p.tagline} onChange={(e) => update(p.code, { tagline: e.target.value })} className="mt-2 !min-h-14 text-xs font-normal" />
                  <div className="mt-2 grid gap-1.5 font-normal"><Toggle checked={p.highlight} onChange={(v) => update(p.code, { highlight: v })} label={<span className="text-xs">Most popular</span>} /><Toggle checked={p.isPublic} onChange={(v) => update(p.code, { isPublic: v })} label={<span className="text-xs">On pricing page</span>} /></div>
                  <Button size="sm" className="mt-3" full icon={<Save className="size-3.5" />} onClick={() => savePlan(p)}>Save {p.name}</Button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => (
              <Fragment key={g}>
                <tr className="bg-surface-2"><td colSpan={plans.length + 1} className="px-4 py-2 text-xs font-bold uppercase tracking-wide text-primary">{g}</td></tr>
                {FEATURES.filter((f) => f.group === g).map((f) => (
                  <tr key={f.key} className="border-b border-line">
                    <td className="px-4 py-2.5"><div className="font-semibold">{f.label}</div><div className="text-xs text-muted">{f.key}</div></td>
                    {plans.map((p) => <td key={p.code} className="px-4 py-2.5"><input type="checkbox" className="size-5 cursor-pointer accent-[var(--primary)]" checked={p.features.includes(f.key)} onChange={() => toggleFeature(p.code, f.key)} /></td>)}
                  </tr>
                ))}
              </Fragment>
            ))}
            <tr className="bg-surface-2"><td colSpan={plans.length + 1} className="px-4 py-2 text-xs font-bold uppercase tracking-wide text-primary">Limits (-1 = unlimited)</td></tr>
            {(Object.keys(LIMIT_LABELS) as (keyof Limits)[]).map((k) => (
              <tr key={k} className="border-b border-line"><td className="px-4 py-2.5 font-semibold">{LIMIT_LABELS[k]}</td>{plans.map((p) => <td key={p.code} className="px-4 py-2"><Input type="number" min={-1} className="!h-9 w-24" value={p.limits[k]} onChange={(e) => update(p.code, { limits: { ...p.limits, [k]: e.target.value as never } })} /></td>)}</tr>
            ))}
          </tbody>
        </table>
      </Card>

      <h2 className="mb-4 mt-10 font-display text-xl font-bold">Add-ons</h2>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {data.addons.map((a) => (
          <Card key={a.code} className="cursor-pointer hover:border-primary" >
            <button className="w-full text-left" onClick={() => setAddon(a)}>
              <div className="flex items-start justify-between"><div className="font-display text-lg font-bold">{a.name}</div><Badge tone={a.isPublic ? 'success' : 'neutral'}>{a.isPublic ? 'public' : 'hidden'}</Badge></div>
              <p className="mt-1 text-sm text-muted">{a.description}</p>
              <div className="mt-3 flex flex-wrap gap-1.5">{a.features.map((f) => <Badge key={f} tone="primary">{f}</Badge>)}{Object.entries(a.limitsDelta).map(([k, v]) => <Badge key={k}>+{v} {k}</Badge>)}</div>
              <div className="mt-3 font-bold">MYR {a.monthlyPrice} / month{a.perUnit ? ' each' : ''}</div>
            </button>
          </Card>
        ))}
      </div>
      {addon && <AddonModal addon={addon} onClose={() => setAddon(null)} onSaved={() => { setAddon(null); void reload() }} />}
      {newPlan && <NewPlanModal onClose={() => setNewPlan(false)} onSaved={() => { setNewPlan(false); void reload() }} />}
    </>
  )
}

function AddonModal({ addon, onClose, onSaved }: { addon: Partial<Addon>; onClose: () => void; onSaved: () => void }) {
  const { token } = useSuper()
  const { toast } = useUI()
  const isNew = !addon.code
  const [f, setF] = useState<Partial<Addon>>(addon)
  const save = async () => {
    try {
      const body = { name: f.name, description: f.description ?? '', monthlyPrice: Number(f.monthlyPrice), currency: f.currency ?? 'MYR', features: f.features ?? [], limitsDelta: Object.fromEntries(Object.entries(f.limitsDelta ?? {}).filter(([, v]) => v !== undefined && String(v) !== '').map(([k, v]) => [k, Number(v)])), perUnit: !!f.perUnit, isPublic: !!f.isPublic, sortOrder: Number(f.sortOrder ?? 10) }
      await api(isNew ? '/billing/super/addons' : `/billing/super/addons/${addon.code}`, { method: isNew ? 'POST' : 'PUT', token, body: isNew ? { ...body, code: f.code } : body })
      toast('Add-on saved')
      onSaved()
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }
  return (
    <Modal open onClose={onClose} size="lg" title={isNew ? 'New add-on' : `Edit ${addon.name}`} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={save}>Save</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        {isNew && <Field label="Code" hint="lowercase, e.g. delivery_pack"><Input value={f.code ?? ''} onChange={(e) => setF({ ...f, code: e.target.value })} /></Field>}
        <Field label="Name"><Input value={f.name ?? ''} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Monthly price"><Input type="number" value={f.monthlyPrice ?? 0} onChange={(e) => setF({ ...f, monthlyPrice: e.target.value as never })} /></Field>
        <Field label="Description" className="sm:col-span-2"><Textarea value={f.description ?? ''} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <div className="sm:col-span-2"><div className="mb-2 text-sm font-semibold">Unlocks features</div><div className="flex flex-wrap gap-2">{FEATURES.map((ft) => <button key={ft.key} type="button" onClick={() => setF({ ...f, features: f.features?.includes(ft.key) ? f.features.filter((x) => x !== ft.key) : [...(f.features ?? []), ft.key] })} className={`rounded-xl border px-2.5 py-1.5 text-xs font-semibold ${f.features?.includes(ft.key) ? 'border-primary bg-primary-soft text-primary-deep' : 'border-line'}`}>{ft.label}</button>)}</div></div>
        <div className="sm:col-span-2"><div className="mb-2 text-sm font-semibold">Adds to limits (per unit)</div><div className="grid grid-cols-3 gap-2">{(Object.keys(LIMIT_LABELS) as (keyof Limits)[]).map((k) => <Field key={k} label={<span className="text-xs">{LIMIT_LABELS[k]}</span>}><Input type="number" value={f.limitsDelta?.[k] ?? ''} onChange={(e) => setF({ ...f, limitsDelta: { ...f.limitsDelta, [k]: e.target.value === '' ? undefined : Number(e.target.value) } })} /></Field>)}</div></div>
        <Toggle checked={!!f.perUnit} onChange={(v) => setF({ ...f, perUnit: v })} label="Sold per unit" description="Can buy more than one" />
        <Toggle checked={!!f.isPublic} onChange={(v) => setF({ ...f, isPublic: v })} label="Show on pricing page" />
      </div>
    </Modal>
  )
}

function NewPlanModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { token } = useSuper()
  const { toast } = useUI()
  const [f, setF] = useState({ code: '', name: '', monthlyPrice: 0, yearlyPrice: 0 })
  const save = async () => {
    try {
      await api('/billing/super/plans', { token, body: { ...f, monthlyPrice: Number(f.monthlyPrice), yearlyPrice: Number(f.yearlyPrice), tagline: '', currency: 'MYR', features: ['pos', 'menu', 'tables', 'invoices', 'offline_payments', 'preset_reports', 'qr_menu_view'], limits: { pos_terminals: 1, kiosks: 0, kds_screens: 0, outlets: 1, staff: 5 }, highlight: false, isPublic: false, sortOrder: 10 } })
      toast('Plan created — set its features in the table')
      onSaved()
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }
  return (
    <Modal open onClose={onClose} size="sm" title="New plan" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={save}>Create</Button></>}>
      <div className="grid gap-4">
        <Field label="Code" hint="lowercase, e.g. enterprise"><Input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} /></Field>
        <Field label="Name"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3"><Field label="Monthly"><Input type="number" value={f.monthlyPrice} onChange={(e) => setF({ ...f, monthlyPrice: Number(e.target.value) })} /></Field><Field label="Yearly"><Input type="number" value={f.yearlyPrice} onChange={(e) => setF({ ...f, yearlyPrice: Number(e.target.value) })} /></Field></div>
      </div>
    </Modal>
  )
}
