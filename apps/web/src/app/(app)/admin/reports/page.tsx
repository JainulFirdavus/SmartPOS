'use client'

import { useMemo, useState } from 'react'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Download, FileSpreadsheet, Lock, Store } from 'lucide-react'
import { CHANNEL_LABELS, type Channel } from '@rp/common/features'
import { Button, Card, CardHeader, EmptyState, Input, PageHeader, Segmented, Skeleton, Stat, Table, useUI } from '@/components/ui'
import { download } from '@/lib/api'
import { useData } from '@/lib/hooks'
import { money } from '@/lib/format'
import { PAYMENT_LABEL } from '@/lib/orders'
import { useAdmin } from '../session'
import { BranchPicker } from '../branch'
import { KitchenTimes } from './kitchen-times'

const COLORS = ['#f97316', '#0ea5e9', '#22c55e', '#a855f7', '#eab308', '#ef4444']
type Preset = 'today' | 'yesterday' | '7d' | '30d' | 'month' | 'custom'

function rangeFor(p: Preset, custom: { from: string; to: string }) {
  const start = new Date()
  start.setHours(0, 0, 0, 0)
  const end = new Date()
  if (p === 'yesterday') { start.setDate(start.getDate() - 1); end.setTime(start.getTime() + 864e5 - 1) }
  if (p === '7d') start.setDate(start.getDate() - 6)
  if (p === '30d') start.setDate(start.getDate() - 29)
  if (p === 'month') start.setDate(1)
  if (p === 'custom' && custom.from) return { from: new Date(`${custom.from}T00:00:00`), to: new Date(`${custom.to || custom.from}T23:59:59`) }
  return { from: start, to: end }
}

export default function Reports() {
  const { token, currency, has, me, branch, branchQs, multiBranch, outletName, setBranch } = useAdmin()
  const { toast } = useUI()
  const [preset, setPreset] = useState<Preset>('7d')
  const [custom, setCustom] = useState({ from: '', to: '' })
  const r = useMemo(() => rangeFor(preset, custom), [preset, custom])
  const range = `from=${encodeURIComponent(r.from.toISOString())}&to=${encodeURIComponent(r.to.toISOString())}&tz=${encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)}`
  const qs = branchQs ? `${range}&${branchQs}` : range
  const { data: branches } = useData<any[]>(multiBranch && !branch ? `/orders/reports/branches?${range}` : null, token)
  const { data } = useData<any>(`/orders/reports/summary?${qs}`, token)
  const { data: adv, error: advError } = useData<any>(has('advanced_reports') ? `/orders/reports/advanced?${qs}` : null, token)
  const m = (n: number) => money(n, currency)

  const exp = async (type: string, format: 'xlsx' | 'csv') => {
    try {
      await download(`/orders/reports/export?type=${type}&format=${format}&${qs}`, token, `${type}.${format}`)
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }

  return (
    <>
      <PageHeader title={branch ? `Reports · ${outletName(branch)}` : 'Reports'} subtitle={multiBranch && !branch ? 'Sales, dishes, payments and trends for all branches combined. Pick a branch to see only its numbers.' : 'Sales, dishes, payments and trends. Export to Excel for your accountant.'}
        actions={<div className="flex flex-wrap items-center gap-2">
          <BranchPicker />
          <Segmented value={preset} onChange={setPreset} size="sm" options={[{ value: 'today', label: 'Today' }, { value: 'yesterday', label: 'Yesterday' }, { value: '7d', label: '7 days' }, { value: '30d', label: '30 days' }, { value: 'month', label: 'This month' }, { value: 'custom', label: 'Custom' }]} />
          {preset === 'custom' && <><Input type="date" className="!h-9 w-auto" value={custom.from} onChange={(e) => setCustom({ ...custom, from: e.target.value })} /><Input type="date" className="!h-9 w-auto" value={custom.to} onChange={(e) => setCustom({ ...custom, to: e.target.value })} /></>}
        </div>} />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {data ? <>
          <Stat label="Net sales" value={m(data.totals.revenue)} hint={`${data.totals.invoices} bills`} />
          <Stat label="Average bill" value={m(data.totals.avgTicket)} tone="info" />
          <Stat label="Gross profit" value={m(data.totals.profit)} hint={`Cost of food ${m(data.totals.cost)}`} tone="success" />
          <Stat label="Tax collected" value={m(data.totals.tax)} hint={`Discounts ${m(data.totals.discount)} · voids ${data.voids.count}`} tone="warning" />
        </> : [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28" />)}
      </div>

      {multiBranch && !branch && (
        <Card className="mt-6">
          <CardHeader title="Branches compared" subtitle="Sales per outlet in this period. Click a branch to open its own report." icon={<Store className="size-5" />} />
          {branches ? (() => {
            const total = branches.reduce((n, b) => n + b.revenue, 0)
            const rows = me.outlets.map((o) => ({ outlet: o, ...(branches.find((b) => b.outletId === o.id) ?? { revenue: 0, invoices: 0, avgTicket: 0, discount: 0 }) })).sort((a, b) => b.revenue - a.revenue)
            return (
              <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
                <div className="h-56">
                  <ResponsiveContainer><BarChart data={rows.map((x) => ({ name: x.outlet.name, revenue: x.revenue }))} layout="vertical" margin={{ left: 0, right: 12 }}><XAxis type="number" hide /><YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 11, fill: 'var(--muted)' }} tickLine={false} axisLine={false} /><Tooltip formatter={(v) => [m(Number(v)), 'Sales']} /><Bar dataKey="revenue" fill="var(--primary)" radius={[0, 6, 6, 0]} /></BarChart></ResponsiveContainer>
                </div>
                <Table head={['Branch', 'Sales', 'Share', 'Bills', 'Avg bill', 'Discounts']}>
                  {rows.map((x) => (
                    <tr key={x.outlet.id} className="cursor-pointer" onClick={() => setBranch(x.outlet.id)}>
                      <td className="font-semibold">{x.outlet.name}</td>
                      <td className="font-bold tabular">{m(x.revenue)}</td>
                      <td className="tabular text-muted">{total ? Math.round((x.revenue / total) * 100) : 0}%</td>
                      <td className="tabular">{x.invoices}</td>
                      <td className="tabular">{m(x.avgTicket)}</td>
                      <td className="tabular text-muted">{m(x.discount)}</td>
                    </tr>
                  ))}
                </Table>
              </div>
            )
          })() : <Skeleton className="h-40" />}
        </Card>
      )}

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Sales trend" />
          <div className="h-72">
            {data?.series?.length ? <ResponsiveContainer>
              <AreaChart data={data.series} margin={{ left: -6, right: 8 }}>
                <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--primary)" stopOpacity={0.35} /><stop offset="100%" stopColor="var(--primary)" stopOpacity={0} /></linearGradient></defs>
                <CartesianGrid vertical={false} stroke="var(--line)" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--muted)' }} tickLine={false} axisLine={false} />
                <YAxis tick={{ fontSize: 11, fill: 'var(--muted)' }} tickLine={false} axisLine={false} />
                <Tooltip contentStyle={{ borderRadius: 12, border: '1px solid var(--line)' }} formatter={(v) => [m(Number(v)), 'Sales']} />
                <Area dataKey="revenue" stroke="var(--primary)" strokeWidth={2.5} fill="url(#g)" />
              </AreaChart>
            </ResponsiveContainer> : <EmptyState title="No sales in this period" />}
          </div>
        </Card>
        <Card>
          <CardHeader title="Payment methods" />
          <div className="h-48">
            {data?.payments?.length ? <ResponsiveContainer><PieChart><Pie data={data.payments} dataKey="total" nameKey="method" innerRadius={50} outerRadius={80} paddingAngle={3}>{data.payments.map((_: unknown, i: number) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}</Pie><Tooltip formatter={(v, n) => [m(Number(v)), PAYMENT_LABEL[String(n)] ?? n]} /></PieChart></ResponsiveContainer> : <EmptyState title="—" />}
          </div>
          <div className="mt-2 grid gap-1.5 text-sm">{data?.payments?.map((p: any, i: number) => <div key={p.method} className="flex items-center justify-between"><span className="flex items-center gap-2"><span className="size-2.5 rounded-full" style={{ background: COLORS[i % COLORS.length] }} />{PAYMENT_LABEL[p.method] ?? p.method} · {p.count}</span><b className="tabular">{m(p.total)}</b></div>)}</div>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2" padded={false}>
          <div className="p-5 pb-0"><CardHeader title="Top dishes" /></div>
          {data?.items?.length ? <Table head={['Dish', 'Qty', 'Sales', 'Profit']}>{data.items.slice(0, 15).map((i: any) => <tr key={i.name}><td className="font-semibold">{i.name}</td><td>{i.qty}</td><td className="tabular">{m(i.revenue)}</td><td className="tabular text-success">{m(i.revenue - i.cost)}</td></tr>)}</Table> : <EmptyState title="No dishes sold yet" />}
        </Card>
        <Card>
          <CardHeader title="Busiest hours" />
          <div className="h-64">
            {data && <ResponsiveContainer><BarChart data={data.hours.filter((h: any) => h.hour >= 6)} layout="vertical" margin={{ left: -10 }}><XAxis type="number" hide /><YAxis type="category" dataKey="label" tick={{ fontSize: 10, fill: 'var(--muted)' }} width={48} tickLine={false} axisLine={false} interval={1} /><Tooltip formatter={(v) => [m(Number(v)), 'Sales']} /><Bar dataKey="revenue" fill="var(--primary)" radius={[0, 6, 6, 0]} /></BarChart></ResponsiveContainer>}
          </div>
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader title="Advanced reports" subtitle="Channels, staff performance, outlets and kitchen speed" icon={has('advanced_reports') ? undefined : <Lock className="size-5" />} />
        {!has('advanced_reports') ? <p className="text-sm text-muted">Part of the Premium plan. <a href="/admin/billing" className="font-bold text-primary">Upgrade</a></p> : advError ? <p className="text-sm text-danger">{advError.message}</p> : adv ? (
          <div className="grid gap-6 lg:grid-cols-3">
            <div><div className="mb-2 text-sm font-bold">Orders by channel</div>{adv.channels.map((c: any) => <div key={c.channel} className="flex justify-between border-b border-line py-2 text-sm"><span>{CHANNEL_LABELS[c.channel as Channel]}</span><span><b>{c.orders}</b> · {m(c.value)}</span></div>)}</div>
            <div><div className="mb-2 text-sm font-bold">Staff</div>{adv.staff.map((s: any) => <div key={s.name} className="flex justify-between border-b border-line py-2 text-sm"><span>{s.name}</span><span><b>{m(s.revenue)}</b> · {s.invoices} bills</span></div>)}</div>
            <div><div className="mb-2 text-sm font-bold">Speed</div>
              <div className="grid grid-cols-2 gap-3"><Stat label="Accept QR/kiosk" value={`${Math.round(adv.speed.acceptSeconds / 60)}m ${adv.speed.acceptSeconds % 60}s`} /><Stat label="Kitchen time" value={`${Math.round(adv.speed.prepSeconds / 60)} min`} tone="info" /></div>
              <p className="mt-2 text-xs text-muted">{adv.rejectedOrders} orders rejected</p>
            </div>
          </div>
        ) : <Skeleton className="h-32" />}
      </Card>

      <KitchenTimes qs={qs} />

      <Card className="mt-6">
        <CardHeader title="Export" subtitle={`${has('accounting_export') ? 'Excel workbooks ready for your accounting software, or CSV.' : 'CSV on every plan. Excel exports come with the Standard plan.'}${multiBranch ? (branch ? ` Only ${outletName(branch)}.` : ' All branches.') : ''}`} icon={<FileSpreadsheet className="size-5" />} />
        <div className="grid gap-3 sm:grid-cols-3">
          {[['invoices', 'Invoice register'], ['items', 'Item sales'], ['daily', 'Daily summary']].map(([t, l]) => (
            <div key={t} className="flex items-center justify-between gap-2 rounded-2xl border border-line p-4">
              <span className="font-semibold">{l}</span>
              <span className="flex gap-1.5"><Button size="sm" variant="secondary" onClick={() => exp(t, 'csv')}>CSV</Button><Button size="sm" icon={<Download className="size-3.5" />} disabled={!has('accounting_export')} onClick={() => exp(t, 'xlsx')}>Excel</Button></span>
            </div>
          ))}
        </div>
      </Card>
    </>
  )
}
