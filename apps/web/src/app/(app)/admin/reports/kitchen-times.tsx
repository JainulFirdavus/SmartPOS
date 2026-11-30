'use client'

import { useState } from 'react'
import { ChefHat, Lock } from 'lucide-react'
import { CHANNEL_LABELS, ORDER_TYPE_LABELS, kdsSettings, kdsStation, type Channel, type OrderType } from '@rp/common/features'
import { Badge, Card, CardHeader, EmptyState, Modal, Segmented, Skeleton, Stat, Table } from '@/components/ui'
import { useData } from '@/lib/hooks'
import { time } from '@/lib/format'
import { useAdmin } from '../session'

/** 75 → "1:15", 3725 → "1:02:05", 0 → "—". */
export const duration = (seconds: number | null | undefined) => {
  if (!seconds || seconds < 0) return '—'
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = String(Math.floor(seconds % 60)).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
}
const gap = (from?: string | null, to?: string | null) => (from && to ? (new Date(to).getTime() - new Date(from).getTime()) / 1000 : null)

type Row = { name: string; qty: number; station: string; startedAt: string | null; startedBy: string | null; doneAt: string | null; doneBy: string | null }
type KOrder = { id: string; number: string; type: string; channel: string; tableName: string | null; status: string; receivedAt: string; startedAt: string | null; readyAt: string | null; servedAt: string | null; items: Row[] }

/** Reports → Kitchen times: every start / done tap from the kitchen display, summarised and per order. */
export function KitchenTimes({ qs }: { qs: string }) {
  const { token, has } = useAdmin()
  const enabled = has('kds')
  const { data } = useData<any>(enabled ? `/orders/reports/kitchen?${qs}` : null, token)
  const { data: settings } = useData<{ kds?: any }>(enabled ? '/orders/settings' : null, token)
  const [view, setView] = useState<'stations' | 'dishes' | 'orders'>('stations')
  const [open, setOpen] = useState<KOrder | null>(null)
  const st = (key: string) => kdsStation(kdsSettings(settings?.kds), key)

  return (
    <Card className="mt-6" padded={false}>
      <div className="p-5 pb-0">
        <CardHeader title="Kitchen times" subtitle="From the kitchen display: how long orders wait before cooking starts, how long each dish takes, and who did what." icon={enabled ? <ChefHat className="size-5" /> : <Lock className="size-5" />}
          action={enabled ? <Segmented size="sm" value={view} onChange={setView} options={[{ value: 'stations', label: 'Stations' }, { value: 'dishes', label: 'Dishes' }, { value: 'orders', label: 'Orders' }]} /> : undefined} />
      </div>
      {!enabled ? <p className="px-5 pb-5 text-sm text-muted">Comes with the kitchen display (Premium plan). <a href="/admin/billing" className="font-bold text-primary">Upgrade</a></p> : !data ? <div className="p-5"><Skeleton className="h-40" /></div> : (
        <>
          <div className="grid gap-4 px-5 pb-5 sm:grid-cols-2 xl:grid-cols-4">
            <Stat label="Wait before cooking" value={duration(data.totals.toStart)} hint="received → first dish started" />
            <Stat label="Received to ready" value={duration(data.totals.toReady)} hint={`${data.totals.orders} orders`} tone="info" />
            <Stat label="Ready to served" value={duration(data.totals.toServe)} hint="waiting at the pass" tone="success" />
            <Stat label="Late orders" value={data.totals.late} hint="ready after more than 20 min" tone={data.totals.late ? 'danger' : 'success'} />
          </div>
          {view === 'stations' && (data.stations.length ? (
            <Table head={['Station', 'Dishes done', 'Avg wait', 'Avg cooking', 'Slowest']}>
              {data.stations.map((r: any) => <tr key={r.station}>
                <td><span className="flex items-center gap-2 font-semibold"><span className="size-3 rounded-full" style={{ background: st(r.station).color }} />{st(r.station).name}</span></td>
                <td className="tabular">{r.qty}</td><td className="tabular">{duration(r.wait)}</td><td className="font-bold tabular">{duration(r.cook)}</td><td className="tabular text-muted">{duration(r.slowest)}</td>
              </tr>)}
            </Table>
          ) : <EmptyState title="No dishes finished on the kitchen display in this period" />)}
          {view === 'dishes' && (data.dishes.length ? (
            <Table head={['Dish', 'Station', 'Times made', 'Avg cooking time']}>
              {data.dishes.map((r: any) => <tr key={`${r.name}:${r.station}`}>
                <td className="font-semibold">{r.name}</td>
                <td><span className="flex items-center gap-2"><span className="size-2.5 rounded-full" style={{ background: st(r.station).color }} />{st(r.station).name}</span></td>
                <td className="tabular">{r.qty}</td><td className="font-bold tabular">{duration(r.cook)}</td>
              </tr>)}
            </Table>
          ) : <EmptyState title="No dishes finished on the kitchen display in this period" />)}
          {view === 'orders' && (data.orders.length ? (
            <Table head={['Order', 'Received', 'Started', 'Ready', 'Served', 'Kitchen time']}>
              {data.orders.map((o: KOrder) => {
                const total = gap(o.receivedAt, o.readyAt)
                return <tr key={o.id} className="cursor-pointer" onClick={() => setOpen(o)}>
                  <td><div className="font-semibold">#{o.number}</div><div className="text-xs text-muted">{o.tableName ? `Table ${o.tableName}` : ORDER_TYPE_LABELS[o.type as OrderType] ?? o.type} · {CHANNEL_LABELS[o.channel as Channel] ?? o.channel}</div></td>
                  <td className="tabular">{time(o.receivedAt)}</td>
                  <td className="tabular">{o.startedAt ? <>{time(o.startedAt)} <span className="text-xs text-muted">+{duration(gap(o.receivedAt, o.startedAt))}</span></> : '—'}</td>
                  <td className="tabular">{o.readyAt ? time(o.readyAt) : <Badge tone="warning">cooking</Badge>}</td>
                  <td className="tabular">{o.servedAt ? time(o.servedAt) : '—'}</td>
                  <td><span className={`font-bold tabular ${total && total > 1200 ? 'text-danger' : ''}`}>{duration(total)}</span></td>
                </tr>
              })}
            </Table>
          ) : <EmptyState title="No kitchen orders in this period" />)}
        </>
      )}
      {open && (
        <Modal open onClose={() => setOpen(null)} size="lg" title={`Order #${open.number}`} subtitle={`Received ${time(open.receivedAt)}${open.readyAt ? ` · ready ${time(open.readyAt)} (${duration(gap(open.receivedAt, open.readyAt))})` : ''}${open.servedAt ? ` · served ${time(open.servedAt)}` : ''}`}>
          <Table head={['Dish', 'Station', 'Started', 'Done', 'Waited', 'Cooked']}>
            {open.items.map((i, n) => (
              <tr key={n}>
                <td className="font-semibold">{i.qty}× {i.name}</td>
                <td><span className="flex items-center gap-2"><span className="size-2.5 rounded-full" style={{ background: st(i.station).color }} />{st(i.station).name}</span></td>
                <td>{i.startedAt ? <><div className="tabular">{time(i.startedAt)}</div><div className="text-xs text-muted">{i.startedBy}</div></> : '—'}</td>
                <td>{i.doneAt ? <><div className="tabular">{time(i.doneAt)}</div><div className="text-xs text-muted">{i.doneBy}</div></> : '—'}</td>
                <td className="tabular">{duration(gap(open.receivedAt, i.startedAt))}</td>
                <td className="font-bold tabular">{duration(gap(i.startedAt ?? open.receivedAt, i.doneAt))}</td>
              </tr>
            ))}
          </Table>
        </Modal>
      )}
    </Card>
  )
}
