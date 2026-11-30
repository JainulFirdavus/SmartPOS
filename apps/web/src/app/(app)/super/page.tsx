'use client'

import Link from 'next/link'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { AlertTriangle, Building2, CircleDollarSign, Inbox, MonitorSmartphone, TrendingUp, Users } from 'lucide-react'
import { Badge, Card, CardHeader, PageHeader, Skeleton, Stat } from '@/components/ui'
import { useData } from '@/lib/hooks'
import { ago, money } from '@/lib/format'
import { useSuper } from './session'

export default function SuperOverview() {
  const { token } = useSuper()
  const { data: b } = useData<any>('/billing/super/stats', token)
  const { data: i } = useData<any>('/identity/super/stats', token)
  const { data: merchants } = useData<any[]>('/identity/super/merchants', token)
  const { data: health } = useData<any>('/health', token, { interval: 30000 })
  return (
    <>
      <PageHeader eyebrow="Platform" title="Overview" subtitle="Revenue, customers and the health of every service." />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {b && i ? <>
          <Stat label="MRR" value={money(b.mrr)} hint={`ARR ${money(b.arr)}`} icon={<CircleDollarSign className="size-5" />} />
          <Stat label="Restaurants" value={i.merchants} hint={`${i.new30d} new in 30 days · ${i.suspended} suspended`} icon={<Building2 className="size-5" />} tone="info" />
          <Stat label="On trial" value={b.byStatus.trial ?? 0} hint={`${b.byStatus.active ?? 0} paying · ${b.byStatus.past_due ?? 0} past due`} icon={<TrendingUp className="size-5" />} tone="success" />
          <Stat label="Devices online" value={`${i.devicesOnline} / ${i.devices}`} hint={`${i.users} users · ${i.outlets} outlets`} icon={<MonitorSmartphone className="size-5" />} tone="warning" />
        </> : [0, 1, 2, 3].map((n) => <Skeleton key={n} className="h-28" />)}
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Subscription revenue" subtitle="Payments recorded, last 12 months" />
          <div className="h-64">
            {b?.revenue?.length ? <ResponsiveContainer><AreaChart data={b.revenue}><defs><linearGradient id="r" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--primary)" stopOpacity={0.4} /><stop offset="100%" stopColor="var(--primary)" stopOpacity={0} /></linearGradient></defs><CartesianGrid vertical={false} stroke="var(--line)" /><XAxis dataKey="month" tick={{ fill: 'var(--muted)', fontSize: 11 }} axisLine={false} tickLine={false} /><YAxis tick={{ fill: 'var(--muted)', fontSize: 11 }} axisLine={false} tickLine={false} /><Tooltip contentStyle={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 12 }} formatter={(v) => money(Number(v))} /><Area dataKey="total" stroke="var(--primary)" strokeWidth={2.5} fill="url(#r)" /></AreaChart></ResponsiveContainer> : <div className="grid h-full place-items-center text-sm text-muted">No payments yet</div>}
          </div>
        </Card>
        <Card>
          <CardHeader title="Needs attention" icon={<AlertTriangle className="size-5" />} />
          <div className="grid gap-2 text-sm">
            <Link href="/super/billing" className="flex justify-between rounded-xl bg-surface-2 px-4 py-3"><span className="flex items-center gap-2"><Inbox className="size-4" />Plan change requests</span><Badge tone={b?.openRequests ? 'primary' : 'neutral'}>{b?.openRequests ?? 0}</Badge></Link>
            <Link href="/super/billing" className="flex justify-between rounded-xl bg-surface-2 px-4 py-3"><span className="flex items-center gap-2"><Users className="size-4" />New demo leads</span><Badge tone={b?.newLeads ? 'primary' : 'neutral'}>{b?.newLeads ?? 0}</Badge></Link>
            <Link href="/super/merchants" className="flex justify-between rounded-xl bg-surface-2 px-4 py-3"><span>Renewals in 7 days</span><Badge tone={b?.dueSoon ? 'warning' : 'neutral'}>{b?.dueSoon ?? 0}</Badge></Link>
            <Link href="/super/merchants" className="flex justify-between rounded-xl bg-surface-2 px-4 py-3"><span>Past due</span><Badge tone={b?.byStatus?.past_due ? 'danger' : 'neutral'}>{b?.byStatus?.past_due ?? 0}</Badge></Link>
          </div>
          <div className="mt-5 text-xs font-bold uppercase tracking-wide text-muted">Plans</div>
          <div className="mt-2 grid gap-1.5 text-sm">{b && Object.entries(b.byPlan).map(([k, v]) => <div key={k} className="flex justify-between capitalize"><span>{k}</span><b>{v as number}</b></div>)}</div>
        </Card>
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2" padded={false}>
          <div className="p-5 pb-0"><CardHeader title="Newest restaurants" action={<Link href="/super/merchants" className="text-sm font-bold text-primary">All</Link>} /></div>
          <ul className="divide-y divide-line">{merchants?.slice(0, 8).map((m) => <li key={m.id}><Link href={`/super/merchants/${m.id}`} className="flex items-center gap-4 px-5 py-3 hover:bg-surface-2"><span className="grid size-10 place-items-center rounded-xl bg-primary-soft font-bold text-primary">{m.name.charAt(0)}</span><span className="min-w-0 flex-1"><span className="block truncate font-semibold">{m.name}</span><span className="text-xs text-muted">{m.ownerName} · {m.email}</span></span><Badge tone={m.status === 'active' ? 'success' : 'danger'}>{m.status}</Badge><span className="hidden w-24 text-right text-xs text-muted sm:block">{ago(m.createdAt)}</span></Link></li>)}</ul>
        </Card>
        <Card>
          <CardHeader title="Services" subtitle={health ? (health.ok ? 'All systems normal' : 'Some services are down') : 'Checking…'} />
          <div className="grid gap-2">{health?.services?.map((s: any) => <div key={s.service} className="flex items-center justify-between rounded-xl bg-surface-2 px-4 py-2.5 text-sm"><span className="flex items-center gap-2"><span className={`size-2.5 rounded-full ${s.ok ? 'bg-success' : 'bg-danger'}`} /><span className="capitalize">{s.service}</span></span><span className="text-muted">{s.ms} ms</span></div>)}</div>
        </Card>
      </div>
    </>
  )
}
