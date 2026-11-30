'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { BellRing, Check, ChefHat, CircleDollarSign, Expand, Flame, Layers, Play, RotateCcw, Timer, Volume2, VolumeX } from 'lucide-react'
import { CHANNEL_LABELS, KDS_DEFAULTS, ORDER_TYPE_LABELS, kdsColor, kdsSettings, kdsStation, textOn, type Channel, type KdsSettings, type OrderType } from '@rp/common/features'
import { DeviceGate } from '@/components/device-gate'
import { ThemeRoot } from '@/components/theme'
import { Spinner, useUI } from '@/components/ui'
import { api } from '@/lib/api'
import { beep } from '@/lib/hooks'
import { useRealtime } from '@/lib/socket'
import { cx, time } from '@/lib/format'
import { AllDayPanel, dishKey } from './all-day'

type Item = { id: string; name: string; qty: number; modifiers: { name: string }[]; note: string | null; kdsDone: boolean; station: string; kdsStartedAt: string | null; kdsStartedBy: string | null; kdsDoneAt: string | null; kdsDoneBy: string | null }
type Ticket = { id: string; number: string; channel: Channel; type: string; status: string; tableName: string | null; customerName: string | null; note: string | null; createdAt: string; acceptedAt: string | null; kitchenStartedAt: string | null; readyAt: string | null; paid?: boolean; items: Item[] }

/** Grid sizes (Settings → Kitchen display): minimum card width and a scale for text and buttons. */
const GRID = { compact: { min: 250, zoom: 0.85 }, standard: { min: 290, zoom: 1 }, large: { min: 340, zoom: 1.25 } } as const

function PaidBadge({ paid, big }: { paid: boolean; big?: boolean }) {
  return <span className={cx('inline-flex items-center gap-1 rounded-full font-extrabold uppercase tracking-wide', big ? 'px-3 py-1 text-sm' : 'px-2.5 py-0.5 text-xs', paid ? 'bg-success text-white' : 'bg-danger text-white')}><CircleDollarSign className={big ? 'size-4' : 'size-3.5'} />{paid ? 'Paid' : 'Not paid'}</span>
}

/** 75 → "1:15", 3725 → "1:02:05". */
const clock = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const ss = String(s % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
}
const since = (from: string | null | undefined, to: string | number | null | undefined = Date.now()) => (from ? (new Date(to ?? Date.now()).getTime() - new Date(from).getTime()) / 1000 : 0)
/** When the kitchen received the order: accepted, or created when it went straight to the kitchen. */
const receivedAt = (t: Ticket) => t.acceptedAt ?? t.createdAt

/** Kitchen display: tickets by station, live timers per order and per item, every start/done tracked. */
export default function KdsPage() {
  return <DeviceGate types={['KDS']} theme="kds" label="Kitchen display">{(token) => <Kds token={token} />}</DeviceGate>
}

function Kds({ token }: { token: string }) {
  const { toast } = useUI()
  const [tickets, setTickets] = useState<Ticket[] | null>(null)
  const [station, setStation] = useState('all')
  const [sound, setSound] = useState(true)
  const [kds, setKds] = useState<KdsSettings>(KDS_DEFAULTS)
  const [now, setNow] = useState(() => Date.now())
  // "All day" totals panel: on by default on wide screens, remembered per screen.
  const [totals, setTotals] = useState(false)
  const [picked, setPicked] = useState<string | null>(null)
  useEffect(() => {
    let saved: string | null = null
    try { saved = localStorage.getItem('rp.kds.totals') } catch { /* ignore */ }
    setTotals(saved ? saved === '1' : window.innerWidth >= 1024)
  }, [])
  const toggleTotals = () => setTotals((v) => {
    try { localStorage.setItem('rp.kds.totals', v ? '0' : '1') } catch { /* ignore */ }
    return !v
  })
  const loadSettings = useCallback(() => api<{ kds?: KdsSettings }>('/orders/settings', { token }).then((s) => setKds(kdsSettings(s.kds))).catch(() => {}), [token])
  useEffect(() => { void loadSettings() }, [loadSettings])
  const load = useCallback(() => api<Ticket[]>(`/orders/kds?station=${encodeURIComponent(station)}`, { token }).then(setTickets).catch((e) => toast(e.message, 'error')), [token, station, toast])
  useEffect(() => { void load() }, [load])
  useEffect(() => {
    try { setStation(localStorage.getItem('rp.kds.station') ?? 'all') } catch { /* ignore */ }
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  // A station that was removed in settings falls back to "All".
  useEffect(() => { if (station !== 'all' && !kds.stations.some((s) => s.key === station)) setStation('all') }, [kds.stations, station])
  // A batch tap sends one event per ticket; reload once for the whole burst.
  const reloadTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const reloadSoon = useCallback(() => {
    if (reloadTimer.current) clearTimeout(reloadTimer.current)
    reloadTimer.current = setTimeout(() => void load(), 150)
  }, [load])
  useRealtime(token, (e) => {
    if (e.type === 'settings.changed') { if (e.data?.settings?.kds) setKds(kdsSettings(e.data.settings.kds)); else void loadSettings() }
    if (e.type === 'bill.changed' || e.type === 'invoice.created' || e.type === 'invoice.voided') reloadSoon()
    if (e.type.startsWith('order.')) {
      if (sound && (e.type === 'order.accepted' || (e.type === 'order.created' && e.data.order?.status === 'accepted'))) beep(2)
      reloadSoon()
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
  const batch = async (ids: string[], action: 'start' | 'done') => {
    try {
      const r = await api<{ count: number; skipped: number }>('/orders/order-items/kds-batch', { body: { ids, action }, token })
      if (r.skipped) toast(`${r.skipped} already changed on another screen`, 'info')
      void load()
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }
  const pickStation = (s: string) => {
    setStation(s)
    try { localStorage.setItem('rp.kds.station', s) } catch { /* ignore */ }
  }
  /** start_done: waiting → cooking → done (tap a done item to cook it again). done_only: waiting ⇄ done. */
  const tapItem = (i: Item) => {
    const action = kds.itemFlow === 'done_only' ? (i.kdsDone ? 'reset' : 'done') : i.kdsDone ? 'start' : i.kdsStartedAt ? 'done' : 'start'
    void act(`/orders/order-items/${i.id}/kds`, { action })
  }

  const active = (tickets ?? []).filter((t) => t.status !== 'ready')
  const ready = (tickets ?? []).filter((t) => t.status === 'ready')
  const byStation = kds.colorBy === 'station'
  const legend: [string, string][] = kds.colorBy === 'type' ? (Object.keys(ORDER_TYPE_LABELS) as OrderType[]).map((k) => [ORDER_TYPE_LABELS[k], kds.types[k]]) : kds.colorBy === 'channel' ? (Object.keys(CHANNEL_LABELS) as Channel[]).map((k) => [CHANNEL_LABELS[k], kds.channels[k]]) : []
  const typeLabel = (t: Ticket) => ORDER_TYPE_LABELS[t.type as OrderType] ?? t.type
  const showStationChip = station === 'all' && kds.stations.length > 1
  const list = kds.kdsView.layout === 'list'
  const grid = GRID[kds.kdsView.grid] ?? GRID.standard

  return (
    <ThemeRoot theme="kds" className="flex h-dvh flex-col overflow-hidden">
      <header className="flex h-16 shrink-0 items-center gap-3 border-b border-line px-4">
        <ChefHat className="size-6 text-primary" /><span className="font-display text-xl font-extrabold">Kitchen</span>
        <div className="ml-4 flex min-w-0 gap-1 overflow-x-auto rounded-xl bg-surface-2 p-1">
          <button onClick={() => pickStation('all')} className={cx('h-9 shrink-0 rounded-lg px-4 text-sm font-bold', station === 'all' ? 'bg-primary text-on-primary' : 'text-muted')}>All</button>
          {kds.stations.map((s) => (
            <button key={s.key} onClick={() => pickStation(s.key)} className={cx('flex h-9 shrink-0 items-center gap-2 rounded-lg px-4 text-sm font-bold', station === s.key ? '' : 'text-muted')} style={station === s.key ? { background: s.color, color: textOn(s.color) } : undefined}>
              {station !== s.key && <span className="size-2.5 rounded-full" style={{ background: s.color }} />}{s.name}
            </button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-4 text-sm">
          {legend.length > 0 && <div className="hidden items-center gap-1.5 2xl:flex">{legend.map(([label, c]) => <span key={label} className="rounded-full px-2.5 py-1 text-xs font-bold" style={{ background: c, color: textOn(c) }}>{label}</span>)}</div>}
          <span className="whitespace-nowrap"><b className="text-xl">{active.length}</b> cooking</span><span className="whitespace-nowrap"><b className="text-xl text-success">{ready.length}</b> ready</span>
          <button onClick={toggleTotals} aria-pressed={totals} title="All day totals" className={cx('flex h-10 items-center gap-1.5 rounded-xl px-3 font-bold', totals ? 'bg-primary text-on-primary' : 'bg-surface-2')}><Layers className="size-5" /><span className="hidden md:inline">All day</span></button>
          <button onClick={() => setSound((s) => !s)} aria-label={sound ? 'Mute' : 'Sound on'} className="grid size-10 place-items-center rounded-xl bg-surface-2">{sound ? <Volume2 className="size-5" /> : <VolumeX className="size-5" />}</button>
          <button onClick={() => void document.documentElement.requestFullscreen?.()} aria-label="Full screen" className="grid size-10 place-items-center rounded-xl bg-surface-2"><Expand className="size-5" /></button>
        </div>
      </header>
      {!tickets ? <Spinner className="flex-1" /> : (
       <div className="flex min-h-0 flex-1">
        <div className="min-h-0 min-w-0 flex-1 overflow-y-auto p-4">
          <div className={cx('grid content-start gap-4', list && 'grid-cols-1')} style={list ? undefined : { gridTemplateColumns: `repeat(auto-fill, minmax(${grid.min}px, 1fr))` }}>
            {active.map((t) => {
              const elapsed = since(receivedAt(t), now)
              const mins = elapsed / 60
              const tone = mins >= 20 ? 'border-danger bg-danger-soft' : mins >= 10 ? 'border-warning bg-warning-soft' : 'border-line bg-surface'
              const color = kdsColor(kds, t)
              const stationsHere = [...new Set(t.items.map((i) => i.station))].map((k) => kdsStation(kds, k))
              const waiting = t.items.filter((i) => !i.kdsDone && !i.kdsStartedAt).length
              return (
                <div key={t.id} className={cx('flex overflow-hidden rounded-3xl border-2', list ? 'flex-row flex-wrap' : 'flex-col', tone)} style={{ zoom: grid.zoom }}>
                  {color && <div className={cx('flex items-center justify-between px-4 py-1.5 text-sm font-extrabold uppercase tracking-wide', list && 'basis-full')} style={{ background: color, color: textOn(color) }}><span>{kds.colorBy === 'channel' ? CHANNEL_LABELS[t.channel] : typeLabel(t)}</span><span className="opacity-80">{kds.colorBy === 'channel' ? typeLabel(t) : CHANNEL_LABELS[t.channel]}</span></div>}
                  {byStation && <div className={cx('flex text-xs font-extrabold uppercase tracking-wide', list && 'basis-full')}>{stationsHere.map((s) => <span key={s.key} className="flex-1 truncate px-3 py-1.5 text-center" style={{ background: s.color, color: textOn(s.color) }}>{s.name}</span>)}</div>}
                  <div className={cx('flex items-start justify-between p-4', list ? 'w-72 shrink-0 flex-col gap-2 border-r border-line/60' : 'border-b border-line/60')}>
                    <div><div className="flex flex-wrap items-center gap-2"><span className="font-display text-3xl font-extrabold">#{t.number}</span>{kds.showPayment && <PaidBadge paid={!!t.paid} />}</div><div className="text-sm font-semibold text-muted">{t.tableName ? `Table ${t.tableName}` : typeLabel(t)}{color ? '' : ` · ${CHANNEL_LABELS[t.channel]}`}</div>{t.customerName && <div className="text-sm">{t.customerName}</div>}</div>
                    <div className="text-right">
                      <div className={cx('flex items-center justify-end gap-1 font-display text-2xl font-extrabold tabular', mins >= 20 ? 'text-danger' : mins >= 10 ? 'text-warning' : '')}><Timer className="size-5" />{clock(elapsed)}</div>
                      <div className="text-xs text-muted">received {time(receivedAt(t))}</div>
                    </div>
                  </div>
                  <ul className={cx('flex-1 p-2', list && 'grid min-w-0 content-start gap-x-2 [grid-template-columns:repeat(auto-fill,minmax(260px,1fr))]')}>
                    {t.items.map((i) => {
                      const st = kdsStation(kds, i.station)
                      const cooking = !i.kdsDone && !!i.kdsStartedAt
                      return (
                        <li key={i.id}>
                          <button onClick={() => tapItem(i)} title={i.kdsDone ? `Done by ${i.kdsDoneBy ?? '—'}` : cooking ? `Started by ${i.kdsStartedBy ?? '—'}` : undefined}
                            className={cx('flex w-full items-start gap-3 rounded-2xl py-2.5 pr-3 text-left transition hover:bg-surface-2/60', byStation ? 'border-l-[6px] pl-2.5' : 'pl-3', cooking && 'bg-primary-soft/60', picked && !i.kdsDone && dishKey(i) === picked && 'ring-4 ring-primary ring-inset')}
                            style={byStation ? { borderLeftColor: st.color } : undefined}>
                            <span className={cx('font-display text-2xl font-extrabold', i.kdsDone && 'opacity-40')}>{i.qty}</span>
                            <span className={cx('min-w-0 flex-1', i.kdsDone && 'opacity-40')}>
                              <span className={cx('block text-lg font-bold leading-tight', i.kdsDone && 'line-through')}>{i.name}</span>
                              {i.modifiers.map((m) => <span key={m.name} className="block text-sm text-primary">+ {m.name}</span>)}
                              {i.note && <span className="block text-sm font-bold text-warning">! {i.note}</span>}
                              {showStationChip && !byStation && <span className="mt-1 inline-flex items-center gap-1 text-xs font-bold" style={{ color: st.color }}><span className="size-2 rounded-full" style={{ background: st.color }} />{st.name}</span>}
                            </span>
                            <ItemTimer item={i} received={receivedAt(t)} now={now} flow={kds.itemFlow} />
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                  {t.note && <div className={cx('mx-3 mb-2 rounded-xl bg-warning-soft px-3 py-2 text-sm font-bold text-warning', list && 'order-last basis-full')}>📝 {t.note}</div>}
                  <div className={cx('m-3 flex gap-2', list && 'w-48 shrink-0 flex-col justify-center')}>
                    {kds.itemFlow === 'start_done' && waiting > 0 && <button onClick={() => void act(`/orders/orders/${t.id}/kds-start`, { station })} className="flex h-14 flex-1 items-center justify-center gap-2 rounded-2xl bg-primary text-base font-extrabold text-on-primary active:scale-[.98]"><Play className="size-5" />Start{waiting > 1 ? ' all' : ''}</button>}
                    <button onClick={() => void act(`/orders/orders/${t.id}/status`, { status: 'ready' })} className="flex h-14 flex-1 items-center justify-center gap-2 rounded-2xl bg-success text-lg font-extrabold text-white active:scale-[.98]"><BellRing className="size-5" />Ready</button>
                  </div>
                </div>
              )
            })}
            {ready.map((t) => {
              const c = kdsColor(kds, t) ?? (byStation ? kdsStation(kds, t.items[0]?.station).color : null)
              return (
                <div key={t.id} className={cx('flex rounded-3xl border-2 border-success/50 bg-success-soft p-4 opacity-80', list ? 'flex-row flex-wrap items-center gap-x-6 gap-y-2' : 'flex-col')} style={{ zoom: grid.zoom, ...(c ? { borderLeftWidth: 10, borderLeftColor: c } : {}) }}>
                  <div className="flex items-center justify-between gap-2"><span className="font-display text-3xl font-extrabold">#{t.number}</span><span className="flex flex-wrap gap-1.5">{kds.showPayment && <PaidBadge paid={!!t.paid} />}<span className="rounded-full bg-success px-3 py-1 text-sm font-bold text-white">READY</span></span></div>
                  <div className="mt-1 text-sm text-muted">{t.tableName ? `Table ${t.tableName}` : typeLabel(t)} · {t.items.reduce((s, i) => s + i.qty, 0)} items</div>
                  <div className="mt-1 flex items-center gap-1 text-sm font-bold"><Timer className="size-4" />Ready in {clock(since(receivedAt(t), t.readyAt))}</div>
                  <button onClick={() => void act(`/orders/orders/${t.id}/status`, { status: 'preparing' })} className="mt-3 flex h-11 items-center justify-center gap-2 rounded-xl bg-surface-2 text-sm font-bold"><RotateCcw className="size-4" />Recall</button>
                </div>
              )
            })}
            {!tickets.length && <div className="col-span-full grid w-full flex-1 place-items-center py-20 text-center text-muted"><div><ChefHat className="mx-auto size-16" /><div className="mt-3 text-2xl font-bold">All caught up</div><div>New tickets appear here with a sound.</div></div></div>}
          </div>
        </div>
        {totals && <AllDayPanel tickets={active} kds={kds} now={now} selected={picked} onSelect={setPicked} onBatch={(ids, action) => void batch(ids, action)} />}
       </div>
      )}
    </ThemeRoot>
  )
}

/** Per-item clock: waiting since received → cooking since started → frozen "done in" time. */
function ItemTimer({ item, received, now, flow }: { item: Item; received: string; now: number; flow: KdsSettings['itemFlow'] }) {
  if (item.kdsDone) {
    return <span className="flex shrink-0 flex-col items-end text-success"><Check className="size-6" /><span className="text-xs font-bold tabular">{clock(since(item.kdsStartedAt ?? received, item.kdsDoneAt ?? now))}</span></span>
  }
  if (item.kdsStartedAt) {
    return <span className="flex shrink-0 flex-col items-end text-primary"><span className="flex items-center gap-1 text-sm font-extrabold tabular"><Flame className="size-4 animate-pulse" />{clock(since(item.kdsStartedAt, now))}</span><span className="text-[11px] font-bold uppercase">cooking</span></span>
  }
  return <span className="flex shrink-0 flex-col items-end text-muted"><span className="text-sm font-bold tabular">{clock(since(received, now))}</span><span className="text-[11px] font-bold uppercase">{flow === 'done_only' ? 'tap when done' : 'tap to start'}</span></span>
}
