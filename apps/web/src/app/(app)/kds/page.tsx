'use client'

import { useCallback, useEffect, useState } from 'react'
import { BellRing, Check, ChefHat, Expand, RotateCcw, Volume2, VolumeX } from 'lucide-react'
import { CHANNEL_LABELS, KDS_DEFAULTS, ORDER_TYPE_LABELS, kdsColor, textOn, type Channel, type KdsSettings, type OrderType } from '@rp/common/features'
import { DeviceGate } from '@/components/device-gate'
import { ThemeRoot } from '@/components/theme'
import { Spinner, useUI } from '@/components/ui'
import { api } from '@/lib/api'
import { beep } from '@/lib/hooks'
import { useRealtime } from '@/lib/socket'
import { cx, minutesSince, time } from '@/lib/format'

type Ticket = { id: string; number: string; channel: Channel; type: string; status: string; tableName: string | null; customerName: string | null; note: string | null; createdAt: string; acceptedAt: string | null; readyAt: string | null; items: { id: string; name: string; qty: number; modifiers: { name: string }[]; note: string | null; kdsDone: boolean; station: string }[] }

/** Kitchen display: tickets by station, timers, tap items done, bump to ready (guest’s phone updates live). */
export default function KdsPage() {
  return <DeviceGate types={['KDS']} theme="kds" label="Kitchen display">{(token) => <Kds token={token} />}</DeviceGate>
}

function Kds({ token }: { token: string }) {
  const { toast } = useUI()
  const [tickets, setTickets] = useState<Ticket[] | null>(null)
  const [station, setStation] = useState('all')
  const [sound, setSound] = useState(true)
  const [kds, setKds] = useState<KdsSettings>(KDS_DEFAULTS)
  const loadSettings = useCallback(() => api<{ kds?: KdsSettings }>('/orders/settings', { token }).then((s) => s.kds && setKds(s.kds)).catch(() => {}), [token])
  useEffect(() => { void loadSettings() }, [loadSettings])
  const [, tick] = useState(0)
  const load = useCallback(() => api<Ticket[]>(`/orders/kds?station=${station}`, { token }).then(setTickets).catch((e) => toast(e.message, 'error')), [token, station, toast])
  useEffect(() => { void load() }, [load])
  useEffect(() => {
    try { setStation(localStorage.getItem('rp.kds.station') ?? 'all') } catch { /* ignore */ }
    const t = setInterval(() => tick((n) => n + 1), 20000)
    return () => clearInterval(t)
  }, [])
  useRealtime(token, (e) => {
    if (e.type === 'settings.changed') { if (e.data?.settings?.kds) setKds(e.data.settings.kds); else void loadSettings() }
    if (e.type.startsWith('order.')) {
      if (sound && (e.type === 'order.accepted' || (e.type === 'order.created' && e.data.order?.status === 'accepted'))) beep(2)
      void load()
    }
  })

  const act = async (path: string, body: unknown) => {
    try {
      await api(path, { body, token })
      void load()
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }
  const active = (tickets ?? []).filter((t) => t.status !== 'ready')
  const ready = (tickets ?? []).filter((t) => t.status === 'ready')
  const stations = ['all', 'kitchen', 'bar', 'grill', 'dessert']
  const legend: [string, string][] = kds.colorBy === 'type' ? (Object.keys(ORDER_TYPE_LABELS) as OrderType[]).map((k) => [ORDER_TYPE_LABELS[k], kds.types[k]]) : kds.colorBy === 'channel' ? (Object.keys(CHANNEL_LABELS) as Channel[]).map((k) => [CHANNEL_LABELS[k], kds.channels[k]]) : []
  const typeLabel = (t: Ticket) => ORDER_TYPE_LABELS[t.type as OrderType] ?? t.type

  return (
    <ThemeRoot theme="kds" className="flex h-dvh flex-col overflow-hidden">
      <header className="flex h-16 shrink-0 items-center gap-3 border-b border-line px-4">
        <ChefHat className="size-6 text-primary" /><span className="font-display text-xl font-extrabold">Kitchen</span>
        <div className="ml-4 flex gap-1 rounded-xl bg-surface-2 p-1">{stations.map((s) => <button key={s} onClick={() => { setStation(s); localStorage.setItem('rp.kds.station', s) }} className={cx('h-9 rounded-lg px-4 text-sm font-bold capitalize', station === s ? 'bg-primary text-on-primary' : 'text-muted')}>{s}</button>)}</div>
        <div className="ml-auto flex items-center gap-4 text-sm">{legend.length > 0 && <div className="hidden items-center gap-1.5 xl:flex">{legend.map(([label, c]) => <span key={label} className="rounded-full px-2.5 py-1 text-xs font-bold" style={{ background: c, color: textOn(c) }}>{label}</span>)}</div>}<span><b className="text-xl">{active.length}</b> cooking</span><span><b className="text-xl text-success">{ready.length}</b> ready</span>
          <button onClick={() => setSound((s) => !s)} className="grid size-10 place-items-center rounded-xl bg-surface-2">{sound ? <Volume2 className="size-5" /> : <VolumeX className="size-5" />}</button>
          <button onClick={() => void document.documentElement.requestFullscreen?.()} className="grid size-10 place-items-center rounded-xl bg-surface-2"><Expand className="size-5" /></button>
        </div>
      </header>
      {!tickets ? <Spinner className="flex-1" /> : (
        <div className="min-h-0 flex-1 overflow-x-auto p-4">
          <div className="flex h-full flex-col flex-wrap content-start gap-4">
            {active.map((t) => {
              const mins = minutesSince(t.acceptedAt ?? t.createdAt)
              const tone = mins >= 20 ? 'border-danger bg-danger-soft' : mins >= 10 ? 'border-warning bg-warning-soft' : 'border-line bg-surface'
              const color = kdsColor(kds, t)
              return (
                <div key={t.id} className={cx('flex w-72 flex-col overflow-hidden rounded-3xl border-2', tone)}>
                  {color && <div className="flex items-center justify-between px-4 py-1.5 text-sm font-extrabold uppercase tracking-wide" style={{ background: color, color: textOn(color) }}><span>{kds.colorBy === 'channel' ? CHANNEL_LABELS[t.channel] : typeLabel(t)}</span><span className="opacity-80">{kds.colorBy === 'channel' ? typeLabel(t) : CHANNEL_LABELS[t.channel]}</span></div>}
                  <div className="flex items-start justify-between border-b border-line/60 p-4">
                    <div><div className="font-display text-3xl font-extrabold">#{t.number}</div><div className="text-sm font-semibold text-muted">{t.tableName ? `Table ${t.tableName}` : typeLabel(t)}{color ? '' : ` · ${CHANNEL_LABELS[t.channel]}`}</div>{t.customerName && <div className="text-sm">{t.customerName}</div>}</div>
                    <div className="text-right"><div className={cx('font-display text-2xl font-extrabold tabular', mins >= 20 ? 'text-danger' : mins >= 10 ? 'text-warning' : '')}>{mins}′</div><div className="text-xs text-muted">{time(t.createdAt)}</div></div>
                  </div>
                  <ul className="flex-1 p-2">
                    {t.items.map((i) => (
                      <li key={i.id}><button onClick={() => void act(`/orders/order-items/${i.id}/done`, { done: !i.kdsDone })} className={cx('flex w-full items-start gap-3 rounded-2xl px-3 py-2.5 text-left transition hover:bg-surface-2/60', i.kdsDone && 'opacity-40')}>
                        <span className="font-display text-2xl font-extrabold">{i.qty}</span>
                        <span className="flex-1"><span className={cx('block text-lg font-bold leading-tight', i.kdsDone && 'line-through')}>{i.name}</span>{i.modifiers.map((m) => <span key={m.name} className="block text-sm text-primary">+ {m.name}</span>)}{i.note && <span className="block text-sm font-bold text-warning">! {i.note}</span>}</span>
                        {i.kdsDone && <Check className="size-6 text-success" />}
                      </button></li>
                    ))}
                  </ul>
                  {t.note && <div className="mx-3 mb-2 rounded-xl bg-warning-soft px-3 py-2 text-sm font-bold text-warning">📝 {t.note}</div>}
                  <button onClick={() => void act(`/orders/orders/${t.id}/status`, { status: 'ready' })} className="m-3 flex h-14 items-center justify-center gap-2 rounded-2xl bg-success text-lg font-extrabold text-white active:scale-[.98]"><BellRing className="size-5" />Ready</button>
                </div>
              )
            })}
            {ready.map((t) => (
              <div key={t.id} className="flex w-72 flex-col rounded-3xl border-2 border-success/50 bg-success-soft p-4 opacity-80" style={kdsColor(kds, t) ? { borderLeftWidth: 10, borderLeftColor: kdsColor(kds, t)! } : undefined}>
                <div className="flex items-center justify-between"><span className="font-display text-3xl font-extrabold">#{t.number}</span><span className="rounded-full bg-success px-3 py-1 text-sm font-bold text-white">READY</span></div>
                <div className="mt-1 text-sm text-muted">{t.tableName ? `Table ${t.tableName}` : typeLabel(t)} · {t.items.reduce((s, i) => s + i.qty, 0)} items</div>
                <button onClick={() => void act(`/orders/orders/${t.id}/status`, { status: 'preparing' })} className="mt-3 flex h-11 items-center justify-center gap-2 rounded-xl bg-surface-2 text-sm font-bold"><RotateCcw className="size-4" />Recall</button>
              </div>
            ))}
            {!tickets.length && <div className="grid w-full flex-1 place-items-center text-center text-muted"><div><ChefHat className="mx-auto size-16" /><div className="mt-3 text-2xl font-bold">All caught up</div><div>New tickets appear here with a sound.</div></div></div>}
          </div>
        </div>
      )}
    </ThemeRoot>
  )
}
