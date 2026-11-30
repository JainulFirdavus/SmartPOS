'use client'

import Link from 'next/link'
import { Fragment, useEffect, useState } from 'react'
import { Check, ChevronDown, Minus, MonitorSmartphone, Printer, Smartphone, Sparkles, Store, Tablet } from 'lucide-react'
import { FEATURES, LIMIT_LABELS, type Limits } from '@rp/common/features'
import { MarketingFooter, MarketingNav } from '@/components/marketing'
import { Button, Field, Input, Segmented, Select, Textarea, useUI } from '@/components/ui'
import { api } from '@/lib/api'
import { money } from '@/lib/format'

type Plan = { code: string; name: string; tagline: string; monthlyPrice: number; yearlyPrice: number; currency: string; features: string[]; limits: Limits; highlight: boolean }
type Addon = { code: string; name: string; description: string; monthlyPrice: number; currency: string; perUnit: boolean }

const FAQ = [
  ['Which hardware do I need?', 'Any device with a modern browser: Windows or Mac PCs, iPads, Android tablets and phones. Receipts print to 58/80 mm ESC/POS thermal printers over the network, USB (Chrome) or Bluetooth (Chrome on Android). A cash drawer plugs into the printer.'],
  ['How does the 30-day free trial work?', 'Sign up with your restaurant name and email. You get every Premium feature for 30 days. Choose a plan any time; nothing is charged during the trial.'],
  ['Can I change plans later?', 'Yes. During the trial you switch instantly from the admin portal. After that, upgrades are confirmed by our team once the new amount is paid, usually within a business day.'],
  ['What happens to my data if I stop?', 'Your menu, sales and reports stay safe. Selling screens pause until the subscription is renewed, and you can export reports to Excel at any time.'],
  ['Can I bring my existing menu?', 'Yes. Our team can import your menu list, or you can add categories, dishes, photos and options in the menu editor in minutes.'],
  ['Does it work if the internet is slow?', 'Screens reconnect automatically and refresh as soon as the connection is back. For the most reliable setup, keep the POS and kitchen display on the same Wi-Fi.'],
]

export default function PricingPage() {
  const [data, setData] = useState<{ plans: Plan[]; addons: Addon[] } | null>(null)
  const [cycle, setCycle] = useState<'monthly' | 'yearly'>('monthly')
  const [compare, setCompare] = useState(false)
  const [open, setOpen] = useState<number | null>(0)
  useEffect(() => { api('/billing/plans').then(setData).catch(() => setData({ plans: [], addons: [] })) }, [])

  const groups = [...new Set(FEATURES.map((f) => f.group))]

  return (
    <div className="bg-white">
      <MarketingNav />
      <div className="bg-gradient-to-r from-orange-500 to-orange-600 px-4 py-2.5 text-center text-sm font-semibold text-white">🎉 Start with a 30-day free trial of every Premium feature — no credit card needed</div>

      <section className="relative overflow-hidden bg-[#fff7ed] pb-14 pt-16">
        <div className="pointer-events-none absolute left-1/2 top-0 size-[700px] -translate-x-1/2 rounded-full bg-white/60 blur-3xl" />
        <div className="relative mx-auto max-w-3xl px-4 text-center">
          <div className="text-xs font-bold uppercase tracking-[.16em] text-primary">Pricing</div>
          <h1 className="mt-3 font-display text-4xl font-extrabold tracking-tight sm:text-5xl">POS pricing plans</h1>
          <p className="mt-4 text-lg text-muted">Choose your path to success. Every plan includes the POS, menu, tables and invoices — add channels as you grow.</p>
          <div className="mt-8 flex items-center justify-center gap-3">
            <Segmented value={cycle} onChange={setCycle} size="lg" options={[{ value: 'monthly', label: 'Monthly' }, { value: 'yearly', label: 'Yearly' }]} className="bg-white shadow-card" />
            <span className="rounded-full bg-green-100 px-3 py-1 text-xs font-bold text-green-700">2 months free yearly</span>
          </div>
        </div>
      </section>

      <section className="mx-auto -mt-2 max-w-7xl px-4 sm:px-6">
        <div className="grid gap-6 lg:grid-cols-3">
          {(data?.plans ?? []).map((p, i) => {
            const prev = data!.plans[i - 1]
            const extra = prev ? p.features.filter((f) => !prev.features.includes(f)) : p.features
            const price = cycle === 'monthly' ? p.monthlyPrice : p.yearlyPrice / 12
            return (
              <div key={p.code} className={`relative flex flex-col rounded-[28px] border bg-white p-7 ${p.highlight ? 'border-primary shadow-[0_30px_60px_-30px_#f9731680] ring-4 ring-primary/10 lg:-mt-4 lg:mb-4' : 'border-line shadow-card'}`}>
                {p.highlight && <span className="absolute -top-3.5 left-1/2 inline-flex -translate-x-1/2 items-center gap-1 rounded-full bg-primary px-3 py-1 text-xs font-bold text-white"><Sparkles className="size-3.5" /> Most popular</span>}
                <h2 className="font-display text-2xl font-extrabold">{p.name}</h2>
                <p className="mt-1 text-sm text-muted">{p.tagline}</p>
                <div className="mt-6 flex items-end gap-1">
                  <span className="font-display text-5xl font-extrabold tracking-tight">{money(price, p.currency).replace(/\.00$/, '')}</span>
                  <span className="pb-2 text-sm text-muted">/ month</span>
                </div>
                <div className="mt-1 h-5 text-xs text-muted">{cycle === 'yearly' ? `${money(p.yearlyPrice, p.currency)} billed yearly` : 'Billed monthly · cancel anytime'}</div>
                <Link href={`/signup?plan=${p.code}&cycle=${cycle}`} className="mt-6"><Button full size="lg" variant={p.highlight ? 'primary' : 'secondary'}>Start free trial</Button></Link>
                <div className="mt-7 text-xs font-bold uppercase tracking-wide text-muted">{prev ? `Everything in ${prev.name}, plus` : 'Key features'}</div>
                <ul className="mt-3 grid gap-2.5 text-sm">
                  {extra.map((f) => <li key={f} className="flex gap-2.5"><Check className="mt-0.5 size-4 shrink-0 text-primary" />{FEATURES.find((x) => x.key === f)?.label ?? f}</li>)}
                  <li className="flex gap-2.5"><Check className="mt-0.5 size-4 shrink-0 text-primary" />{p.limits.pos_terminals === -1 ? 'Unlimited POS terminals' : `${p.limits.pos_terminals} POS terminal${p.limits.pos_terminals > 1 ? 's' : ''}`}</li>
                </ul>
              </div>
            )
          })}
          {!data && [0, 1, 2].map((i) => <div key={i} className="h-[520px] animate-pulse rounded-[28px] bg-surface-2" />)}
        </div>

        <div className="mt-10 text-center">
          <button onClick={() => setCompare((c) => !c)} className="inline-flex items-center gap-2 rounded-full border border-line px-5 py-2.5 text-sm font-bold transition hover:bg-surface-2">
            {compare ? 'Hide' : 'Open'} full plan comparison <ChevronDown className={`size-4 transition ${compare ? 'rotate-180' : ''}`} />
          </button>
        </div>

        {compare && data && (
          <div className="animate-pop mt-6 overflow-x-auto rounded-[28px] border border-line">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="sticky top-16 bg-white">
                <tr>
                  <th className="p-5 text-left font-display text-base">Features</th>
                  {data.plans.map((p) => <th key={p.code} className={`p-5 text-center font-display text-base ${p.highlight ? 'text-primary' : ''}`}>{p.name}</th>)}
                </tr>
              </thead>
              <tbody>
                {groups.map((g) => (
                  <Fragment key={g}>
                    <tr className="bg-[#fff7ed]"><td colSpan={data.plans.length + 1} className="px-5 py-2.5 text-xs font-bold uppercase tracking-wide text-primary-deep">{g}</td></tr>
                    {FEATURES.filter((f) => f.group === g).map((f) => (
                      <tr key={f.key} className="border-t border-line">
                        <td className="px-5 py-3"><div className="font-semibold">{f.label}</div><div className="text-xs text-muted">{f.description}</div></td>
                        {data.plans.map((p) => <td key={p.code} className="px-5 py-3 text-center">{p.features.includes(f.key) ? <Check className="mx-auto size-5 text-primary" /> : ['crm', 'inventory'].includes(f.key) ? <span className="text-xs font-semibold text-muted">Add-on</span> : <Minus className="mx-auto size-4 text-faint" />}</td>)}
                      </tr>
                    ))}
                  </Fragment>
                ))}
                <tr className="bg-[#fff7ed]"><td colSpan={data.plans.length + 1} className="px-5 py-2.5 text-xs font-bold uppercase tracking-wide text-primary-deep">Limits</td></tr>
                {(Object.keys(LIMIT_LABELS) as (keyof Limits)[]).map((k) => (
                  <tr key={k} className="border-t border-line">
                    <td className="px-5 py-3 font-semibold">{LIMIT_LABELS[k]}</td>
                    {data.plans.map((p) => <td key={p.code} className="px-5 py-3 text-center font-semibold">{p.limits[k] === -1 ? 'Unlimited' : p.limits[k] === 0 ? '—' : p.limits[k]}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
        <div className="text-center">
          <div className="text-xs font-bold uppercase tracking-[.16em] text-primary">Premium tools</div>
          <h2 className="mt-2 font-display text-3xl font-extrabold tracking-tight">Add-ons for any plan</h2>
        </div>
        <div className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {(data?.addons ?? []).map((a) => (
            <div key={a.code} className="flex flex-col rounded-3xl border border-line bg-white p-6 shadow-card">
              <div className="font-display text-lg font-bold">{a.name}</div>
              <p className="mt-2 flex-1 text-sm text-muted">{a.description}</p>
              <div className="mt-5 flex items-end justify-between">
                <div><span className="font-display text-2xl font-extrabold">{money(a.monthlyPrice, a.currency).replace(/\.00$/, '')}</span><span className="text-sm text-muted"> / month{a.perUnit ? ' each' : ''}</span></div>
                <Link href="/signup"><Button size="sm" variant="soft">Get started</Button></Link>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-[#faf7f2] py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="text-center">
            <div className="text-xs font-bold uppercase tracking-[.16em] text-primary">Compatible hardware</div>
            <h2 className="mt-2 font-display text-3xl font-extrabold tracking-tight">Repurpose the devices you already own</h2>
          </div>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {[{ i: Store, t: 'POS terminal', d: 'Any PC or tablet with Chrome, Edge or Safari' }, { i: Tablet, t: 'Self-ordering kiosk', d: 'Touch screen or tablet in full-screen mode' }, { i: MonitorSmartphone, t: 'Kitchen & order display', d: 'Any TV, monitor or tablet' }, { i: Smartphone, t: 'Mobile POS', d: 'Android phone with a Bluetooth printer' }, { i: Printer, t: 'Thermal printers', d: '58/80 mm ESC/POS with cash drawer port' }].map((h) => (
              <div key={h.t} className="rounded-3xl border border-line bg-white p-6 text-center shadow-card">
                <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-primary-soft text-primary-deep"><h.i className="size-7" /></span>
                <div className="mt-4 font-display font-bold">{h.t}</div>
                <div className="mt-1 text-xs text-muted">{h.d}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="demo" className="mx-auto grid max-w-7xl gap-12 px-4 py-20 sm:px-6 lg:grid-cols-2">
        <div>
          <div className="text-xs font-bold uppercase tracking-[.16em] text-primary">Not sure which plan?</div>
          <h2 className="mt-2 font-display text-3xl font-extrabold tracking-tight">Schedule a free demo</h2>
          <p className="mt-3 text-muted">Tell us about your restaurant and we will show you the POS, QR ordering and kiosk on your own menu.</p>
          <div className="mt-10">
            <h3 className="font-display text-xl font-bold">Frequently asked questions</h3>
            <div className="mt-4 divide-y divide-line rounded-3xl border border-line">
              {FAQ.map(([q, a], i) => (
                <div key={q}>
                  <button className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left font-semibold" onClick={() => setOpen(open === i ? null : i)}>
                    {q}<ChevronDown className={`size-4 shrink-0 transition ${open === i ? 'rotate-180' : ''}`} />
                  </button>
                  {open === i && <p className="px-5 pb-5 text-sm leading-relaxed text-muted">{a}</p>}
                </div>
              ))}
            </div>
          </div>
        </div>
        <DemoForm plans={data?.plans ?? []} />
      </section>

      <section className="bg-gradient-to-br from-orange-500 to-orange-600 py-16 text-center text-white">
        <h2 className="font-display text-3xl font-extrabold">Take your restaurant to the next level</h2>
        <p className="mt-2 text-orange-100">Set up in an afternoon. Your first 30 days are on us.</p>
        <Link href="/signup" className="mt-6 inline-block"><Button size="lg" className="!bg-white !text-orange-600">Start free trial</Button></Link>
      </section>
      <MarketingFooter />
    </div>
  )
}

function DemoForm({ plans }: { plans: Plan[] }) {
  const { toast } = useUI()
  const [form, setForm] = useState({ name: '', phone: '', email: '', restaurantName: '', area: '', planCode: '', message: '' })
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }))
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      await api('/billing/leads', { body: form })
      setDone(true)
    } catch (err) {
      toast((err as Error).message, 'error')
    } finally {
      setBusy(false)
    }
  }
  if (done) return <div className="grid place-items-center rounded-[28px] border border-line bg-[#fff7ed] p-10 text-center"><div><div className="text-5xl">🙌</div><h3 className="mt-4 font-display text-2xl font-extrabold">Thank you!</h3><p className="mt-2 text-muted">Our team will contact you within one business day.</p></div></div>
  return (
    <form onSubmit={submit} className="grid h-fit gap-4 rounded-[28px] border border-line bg-white p-7 shadow-card">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Your name"><Input required value={form.name} onChange={set('name')} /></Field>
        <Field label="Phone"><Input required type="tel" value={form.phone} onChange={set('phone')} /></Field>
      </div>
      <Field label="Email"><Input type="email" value={form.email} onChange={set('email')} /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Restaurant name"><Input value={form.restaurantName} onChange={set('restaurantName')} /></Field>
        <Field label="Area"><Input value={form.area} onChange={set('area')} placeholder="e.g. Penang" /></Field>
      </div>
      <Field label="Interested in">
        <Select value={form.planCode} onChange={set('planCode')}>
          <option value="">Not sure yet</option>
          {plans.map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}
        </Select>
      </Field>
      <Field label="Message"><Textarea value={form.message} onChange={set('message')} placeholder="Number of tables, outlets, what you use today…" /></Field>
      <Button type="submit" size="lg" loading={busy}>Schedule a free demo</Button>
    </form>
  )
}
