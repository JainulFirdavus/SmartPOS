'use client'

import Link from 'next/link'
import { useCallback } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ArrowRight, ChefHat, CircleDollarSign, Clock, QrCode, Receipt, ShoppingBag, Store, Users } from 'lucide-react'
import { CHANNEL_LABELS, ORDER_STATUS_LABELS, type Channel, type OrderStatus } from '@rp/common/features'
import { Badge, Button, Card, CardHeader, EmptyState, PageHeader, Skeleton, Stat, Table } from '@/components/ui'
import { useData } from '@/lib/hooks'
import { ago, money } from '@/lib/format'
import { statusTone } from '@/lib/orders'
import { useAdmin, useAdminEvents } from './session'
import { BranchPicker, withBranch } from './branch'


export default function Dashboard() {
  const { token, me, currency, branch, branchQs, multiBranch, outletName, setBranch } = useAdmin()
  const { data, reload } = useData<any>(withBranch('/orders/dashboard', branchQs), token)
  const { data: branches, reload: reloadBranches } = useData<any[]>(multiBranch && !branch ? '/orders/reports/branches' : null, token)
  const { data: menu } = useData<any>('/catalog/admin/menu', token)
  const { data: tables } = useData<any[]>('/orders/tables', token)
  const { data: devices } = useData<any>('/identity/devices', token)
  const { data: staff } = useData<any[]>('/identity/staff', token)
  useAdminEvents(['order.*', 'invoice.*', 'bill.changed'], useCallback(() => { void reload(); void reloadBranches() }, [reload, reloadBranches]))

  const dishes = menu?.categories?.reduce((n: number, c: any) => n + c.items.length, 0) ?? 0
  const steps = [
    { done: dishes > 0, label: 'Add your menu', href: '/admin/menu' },
    { done: (tables?.length ?? 0) > 0, label: 'Create tables & print QR codes', href: '/admin/tables' },
    { done: (staff?.filter((s) => s.role !== 'owner').length ?? 0) > 0, label: 'Add staff with POS PINs', href: '/admin/staff' },
    { done: (devices?.devices?.length ?? 0) > 0, label: 'Pair a POS or kitchen screen', href: '/admin/devices' },
  ]
  const setupLeft = steps.filter((s) => !s.done).length

  const hello = new Date().getHours() < 12 ? 'Good morning' : new Date().getHours() < 18 ? 'Good afternoon' : 'Good evening'
  return (
    <>
      <PageHeader eyebrow={branch ? `${me.merchant.name} · ${outletName(branch)}` : me.merchant.name} title={`${hello}, ${me.user.name.split(' ')[0]}`} subtitle={multiBranch && !branch ? 'Here is how today is going across all your branches. Numbers update live as orders come in.' : 'Here is how today is going. Numbers update live as orders come in.'}
        actions={<><BranchPicker /><Link href="/admin/orders"><Button variant="secondary" icon={<ChefHat className="size-4" />}>Live orders</Button></Link><Link href="/admin/reports"><Button icon={<ArrowRight className="size-4" />}>Reports</Button></Link></>} />

      {setupLeft > 0 && (
        <Card className="mb-6 border-primary/30 bg-gradient-to-r from-primary-soft to-surface">
          <CardHeader title="Finish setting up" subtitle={`${4 - setupLeft} of 4 done — your restaurant is almost ready for service.`} />
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map((s, i) => (
              <Link key={s.label} href={s.href} className={`flex items-center gap-3 rounded-2xl border p-3 text-sm font-semibold transition hover:shadow-card ${s.done ? 'border-success/30 bg-success-soft/50 text-muted line-through' : 'border-line bg-surface'}`}>
                <span className={`grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold ${s.done ? 'bg-success text-white' : 'bg-primary text-on-primary'}`}>{s.done ? '✓' : i + 1}</span>
                {s.label}
              </Link>
            ))}
          </div>
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {data ? <>
          <Stat label="Sales today" value={money(data.totals.revenue, currency)} hint={`${data.totals.invoices} bills paid`} icon={<CircleDollarSign className="size-5" />} />
          <Stat label="Average bill" value={money(data.totals.avgTicket, currency)} hint={`Discounts ${money(data.totals.discount, currency)}`} icon={<Receipt className="size-5" />} tone="info" />
          <Stat label="Orders today" value={data.live.today} hint={`${data.live.cooking} cooking · ${data.live.ready} ready`} icon={<ShoppingBag className="size-5" />} tone="success" />
          <Stat label="Waiting & open" value={`${data.live.pending} / ${data.openBills}`} hint="orders to accept / open bills" icon={<Clock className="size-5" />} tone={data.live.pending ? 'warning' : 'primary'} />
        </> : [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28" />)}
      </div>


      {multiBranch && !branch && (
        <Card className="mt-6" padded={false}>
          <div className="p-5 pb-0"><CardHeader title="Branches today" subtitle="Every outlet side by side. Click a branch to see only its numbers." icon={<Store className="size-5" />} /></div>
          {branches ? (() => {
            const top = Math.max(1, ...branches.map((b) => b.revenue))
            const rows = me.outlets.map((o) => ({ outlet: o, ...(branches.find((b) => b.outletId === o.id) ?? { revenue: 0, invoices: 0, avgTicket: 0, orders: 0, pending: 0, cooking: 0, ready: 0, openBills: 0 }) })).sort((a, b) => b.revenue - a.revenue)
            return (
              <Table head={['Branch', 'Sales', 'Bills', 'Avg bill', 'Orders', 'Live now', '']}>
                {rows.map((r) => (
                  <tr key={r.outlet.id} className="cursor-pointer" onClick={() => setBranch(r.outlet.id)}>
                    <td><div className="font-semibold">{r.outlet.name}{!r.outlet.isActive && <Badge tone="neutral" className="ml-2">closed</Badge>}</div><div className="text-xs text-muted">{r.outlet.address ?? '—'}</div></td>
                    <td className="min-w-40"><div className="font-bold tabular">{money(r.revenue, currency)}</div><div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full bg-primary" style={{ width: `${(r.revenue / top) * 100}%` }} /></div></td>
                    <td className="tabular">{r.invoices}</td>
                    <td className="tabular">{money(r.avgTicket, currency)}</td>
                    <td className="tabular">{r.orders}</td>
                    <td><div className="flex flex-wrap gap-1.5">{r.pending > 0 && <Badge tone="warning">{r.pending} waiting</Badge>}{r.cooking > 0 && <Badge tone="info">{r.cooking} cooking</Badge>}{r.ready > 0 && <Badge tone="success">{r.ready} ready</Badge>}{r.openBills > 0 && <Badge>{r.openBills} open bills</Badge>}{!r.pending && !r.cooking && !r.ready && !r.openBills && <span className="text-xs text-muted">quiet</span>}</div></td>
                    <td className="text-right"><ArrowRight className="ml-auto size-4 text-muted" /></td>
                  </tr>
                ))}
              </Table>
            )
          })() : <div className="p-5"><Skeleton className="h-24" /></div>}
        </Card>
      )}

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Sales by hour" subtitle="Today" />
          <div className="h-72">
            {data && <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.hours.filter((h: any) => h.hour >= 6)} margin={{ left: -10, right: 8 }}>
                <CartesianGrid vertical={false} stroke="var(--line)" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--muted)' }} tickLine={false} axisLine={false} interval={1} />
                <YAxis tick={{ fontSize: 11, fill: 'var(--muted)' }} tickLine={false} axisLine={false} />
                <Tooltip cursor={{ fill: 'var(--surface-2)' }} contentStyle={{ borderRadius: 12, border: '1px solid var(--line)', background: 'var(--surface)' }} formatter={(v) => [money(Number(v), currency), 'Sales']} />
                <Bar dataKey="revenue" fill="var(--primary)" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>}
          </div>
        </Card>
        <Card>
          <CardHeader title="Top dishes" subtitle="Today" />
          {data?.items?.length ? (
            <ol className="grid gap-3">
              {data.items.slice(0, 7).map((it: any, i: number) => (
                <li key={it.name} className="flex items-center gap-3 text-sm">
                  <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-surface-2 text-xs font-bold text-muted">{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate font-semibold">{it.name}</span>
                  <span className="text-muted">×{it.qty}</span>
                  <span className="w-24 text-right font-bold tabular">{money(it.revenue, currency)}</span>
                </li>
              ))}
            </ol>
          ) : <EmptyState title="No sales yet today">Paid bills will appear here.</EmptyState>}
        </Card>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2" padded={false}>
          <div className="p-5 pb-0"><CardHeader title="Latest orders" action={<Link href="/admin/orders" className="text-sm font-bold text-primary">See all</Link>} /></div>
          {data?.recentOrders?.length ? (
            <ul className="divide-y divide-line">
              {data.recentOrders.map((o: any) => (
                <li key={o.id} className="flex items-center gap-4 px-5 py-3 text-sm">
                  <span className="w-14 font-display font-extrabold">#{o.number}</span>
                  <span className="min-w-0 flex-1 truncate text-muted">{o.items.map((i: any) => `${i.qty}× ${i.name}`).join(', ')}</span>
                  {multiBranch && !branch && <Badge tone="info" className="hidden lg:inline-flex">{outletName(o.outletId)}</Badge>}
                  <Badge tone="neutral" className="hidden sm:inline-flex">{CHANNEL_LABELS[o.channel as Channel]}{o.tableName ? ` · ${o.tableName}` : ''}</Badge>
                  <Badge tone={statusTone(o.status)} dot>{ORDER_STATUS_LABELS[o.status as OrderStatus]}</Badge>
                  <span className="hidden w-20 text-right text-xs text-muted md:block">{ago(o.createdAt)}</span>
                </li>
              ))}
            </ul>
          ) : <EmptyState icon={<QrCode className="size-6" />} title="No orders yet">Orders from the POS, QR codes and kiosk show up here instantly.</EmptyState>}
        </Card>
        <Card>
          <CardHeader title="Payments" subtitle="Today" />
          {data?.payments?.length ? data.payments.map((p: any) => (
            <div key={p.method} className="mb-3">
              <div className="mb-1 flex justify-between text-sm"><span className="font-semibold capitalize">{p.method === 'qr' ? 'DuitNow QR' : p.method}</span><span className="font-bold tabular">{money(p.total, currency)}</span></div>
              <div className="h-2 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(4, (p.total / Math.max(1, data.totals.revenue)) * 100)}%` }} /></div>
            </div>
          )) : <EmptyState icon={<Users className="size-6" />} title="No payments yet" />}
        </Card>
      </div>
    </>
  )
}
