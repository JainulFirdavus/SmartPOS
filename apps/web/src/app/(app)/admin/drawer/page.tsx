'use client'

import { useMemo, useState } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Banknote, DoorOpen, ShieldAlert, Vault } from 'lucide-react'
import { Badge, Card, CardHeader, EmptyState, PageHeader, Segmented, Spinner, Stat, Table, Tabs } from '@/components/ui'
import { useData } from '@/lib/hooks'
import { dateTime, money } from '@/lib/format'
import { useAdmin } from '../session'

type Event = { id: number; reason: 'sale' | 'no_sale' | 'test'; note: string | null; invoiceNumber: string | null; amount: number | null; userName: string; createdAt: string }
type Shift = { id: string; openedBy: string; openingCash: number; openedAt: string; closedAt: string | null; closedBy: string | null; countedCash: number | null; expectedCash: number | null; cashSales: number | null; cardSales: number | null; qrSales: number | null; invoiceCount: number | null; notes: string | null }
const REASON = { sale: 'Cash sale', no_sale: 'No sale', test: 'Test' } as const

/** Cash drawer audit and shift cash counts (ported from the POS app's Cash Drawer page). */
export default function DrawerPage() {
  const { token, currency } = useAdmin()
  const [tab, setTab] = useState<'drawer' | 'shifts'>('drawer')
  const [range, setRange] = useState<'today' | '7d' | 'month'>('today')
  const [reason, setReason] = useState<'all' | Event['reason']>('all')
  const { data: events } = useData<Event[]>('/orders/drawer', token)
  const { data: shifts } = useData<Shift[]>('/orders/shifts', token)
  const m = (n: number | null | undefined) => money(Number(n ?? 0), currency)

  const from = useMemo(() => {
    const d = new Date()
    d.setHours(0, 0, 0, 0)
    if (range === '7d') d.setDate(d.getDate() - 6)
    if (range === 'month') d.setDate(1)
    return d
  }, [range])
  const inRange = (events ?? []).filter((e) => new Date(e.createdAt) >= from)
  const shown = inRange.filter((e) => reason === 'all' || e.reason === reason)
  const chart = useMemo(() => {
    const map = new Map<string, number>()
    for (const e of inRange) {
      const d = new Date(e.createdAt)
      const k = range === 'today' ? `${String(d.getHours()).padStart(2, '0')}:00` : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })
      map.set(k, (map.get(k) ?? 0) + 1)
    }
    return [...map].map(([label, opens]) => ({ label, opens })).reverse()
  }, [inRange, range])
  const byUser = useMemo(() => {
    const map = new Map<string, { name: string; total: number; noSale: number }>()
    for (const e of inRange) {
      const u = map.get(e.userName) ?? { name: e.userName, total: 0, noSale: 0 }
      u.total++
      if (e.reason === 'no_sale') u.noSale++
      map.set(e.userName, u)
    }
    return [...map.values()].sort((a, b) => b.total - a.total)
  }, [inRange])

  return (
    <>
      <PageHeader title="Cash drawer & shifts" subtitle="Every time the drawer opens — with who and why — and each shift’s cash count against what the system expected."
        actions={tab === 'drawer' && <Segmented value={range} onChange={setRange} size="sm" options={[{ value: 'today', label: 'Today' }, { value: '7d', label: '7 days' }, { value: 'month', label: 'This month' }]} />} />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'drawer', label: 'Drawer opens', count: inRange.length }, { value: 'shifts', label: 'Shifts', count: shifts?.length }]} />
      {tab === 'drawer' ? (!events ? <Spinner /> : <>
        <div className="grid gap-4 sm:grid-cols-3">
          <Stat label="Total opens" value={inRange.length} icon={<DoorOpen className="size-5" />} />
          <Stat label="Cash sales" value={inRange.filter((e) => e.reason === 'sale').length} icon={<Banknote className="size-5" />} tone="success" />
          <Stat label="No-sale opens" value={inRange.filter((e) => e.reason === 'no_sale').length} hint="Opened without a sale — check the reasons" icon={<ShieldAlert className="size-5" />} tone={inRange.some((e) => e.reason === 'no_sale') ? 'warning' : 'primary'} />
        </div>
        <div className="mt-6 grid gap-6 xl:grid-cols-3">
          <Card className="xl:col-span-2">
            <CardHeader title={`Opens ${range === 'today' ? 'by hour' : 'by day'}`} />
            <div className="h-56">{chart.length ? <ResponsiveContainer><BarChart data={chart}><CartesianGrid vertical={false} stroke="var(--line)" /><XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--muted)' }} axisLine={false} tickLine={false} /><YAxis allowDecimals={false} tick={{ fontSize: 11, fill: 'var(--muted)' }} axisLine={false} tickLine={false} /><Tooltip /><Bar dataKey="opens" fill="var(--primary)" radius={[6, 6, 0, 0]} /></BarChart></ResponsiveContainer> : <EmptyState title="No drawer opens in this period" />}</div>
          </Card>
          <Card>
            <CardHeader title="By cashier" />
            {byUser.length ? byUser.map((u) => <div key={u.name} className="flex justify-between border-b border-line py-2 text-sm last:border-0"><span className="font-semibold">{u.name}</span><span>{u.total} opens{u.noSale ? <Badge tone="warning" className="ml-2">{u.noSale} no-sale</Badge> : null}</span></div>) : <p className="text-sm text-muted">Nobody yet.</p>}
          </Card>
        </div>
        <Card className="mt-6" padded={false}>
          <div className="flex items-center justify-between border-b border-line p-4"><span className="font-bold">Drawer log</span><Segmented size="sm" value={reason} onChange={setReason} options={[{ value: 'all', label: 'All' }, { value: 'sale', label: 'Cash sale' }, { value: 'no_sale', label: 'No sale' }, { value: 'test', label: 'Test' }]} /></div>
          {shown.length ? <Table head={['When', 'Who', 'Why', 'Invoice', 'Amount', 'Note']}>{shown.map((e) => <tr key={e.id}><td className="whitespace-nowrap text-muted">{dateTime(e.createdAt)}</td><td className="font-semibold">{e.userName}</td><td><Badge tone={e.reason === 'no_sale' ? 'warning' : e.reason === 'sale' ? 'success' : 'neutral'}>{REASON[e.reason]}</Badge></td><td>{e.invoiceNumber ?? '—'}</td><td className="tabular">{e.amount != null ? m(e.amount) : '—'}</td><td className="text-sm text-muted">{e.note ?? ''}</td></tr>)}</Table> : <EmptyState title="Nothing to show" />}
        </Card>
      </>) : (!shifts ? <Spinner /> : (
        <Card padded={false}>
          {shifts.length ? <Table head={['Opened', 'By', 'Float', 'Cash sales', 'Expected', 'Counted', 'Difference', 'Card / QR', 'Closed']}>
            {shifts.map((sh) => {
              const diff = sh.countedCash != null && sh.expectedCash != null ? Number(sh.countedCash) - Number(sh.expectedCash) : null
              return <tr key={sh.id}><td className="whitespace-nowrap text-muted">{dateTime(sh.openedAt)}</td><td className="font-semibold">{sh.openedBy}</td><td className="tabular">{m(sh.openingCash)}</td><td className="tabular">{sh.closedAt ? m(sh.cashSales) : '—'}</td><td className="tabular">{sh.closedAt ? m(sh.expectedCash) : '—'}</td><td className="tabular">{sh.closedAt ? m(sh.countedCash) : '—'}</td><td>{diff == null ? <Badge tone="info">open</Badge> : <Badge tone={Math.abs(diff) < 0.01 ? 'success' : 'danger'}>{diff > 0 ? '+' : ''}{m(diff)}</Badge>}</td><td className="tabular text-sm">{sh.closedAt ? `${m(sh.cardSales)} / ${m(sh.qrSales)}` : '—'}</td><td className="text-sm text-muted">{sh.closedAt ? `${dateTime(sh.closedAt)} · ${sh.closedBy}` : 'still open'}</td></tr>
            })}
          </Table> : <EmptyState icon={<Vault className="size-6" />} title="No shifts yet">Cashiers open a shift with the cash float from the POS menu (⋮ → Open shift) and close it with a cash count.</EmptyState>}
        </Card>
      ))}
    </>
  )
}
