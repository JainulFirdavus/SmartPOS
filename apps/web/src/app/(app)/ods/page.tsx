'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { KDS_DEFAULTS, kdsSettings, type DisplayGrid, type KdsSettings } from '@rp/common/features'
import { DeviceGate } from '@/components/device-gate'
import { ThemeRoot } from '@/components/theme'
import { api } from '@/lib/api'
import { beep } from '@/lib/hooks'
import { useRealtime } from '@/lib/socket'
import { cx, minutesSince } from '@/lib/format'

type Row = { id: string; number: string; customerName: string | null; tableName: string | null; type: string; createdAt: string; readyAt: string | null; paid: boolean | null }

/** Grid sizes (Settings → Kitchen display → Order display): columns and number size for each section. */
const GRID: Record<DisplayGrid, { prep: string; ready: string; prepText: string; readyText: string }> = {
  compact: { prep: 'grid-cols-4 xl:grid-cols-5', ready: 'grid-cols-3', prepText: 'text-3xl py-4', readyText: 'text-5xl py-6' },
  standard: { prep: 'grid-cols-3', ready: 'grid-cols-2', prepText: 'text-5xl py-6', readyText: 'text-7xl py-8' },
  large: { prep: 'grid-cols-2', ready: 'grid-cols-1', prepText: 'text-7xl py-8', readyText: 'text-9xl py-10' },
}

/** Order display (pickup screen): "Preparing" and "Ready" numbers as a grid or a list; ready numbers flash and chime. */
export default function OdsPage() {
  return <DeviceGate types={['ODS']} theme="kds" label="Order display">{(token) => <Ods token={token} />}</DeviceGate>
}

function Ods({ token }: { token: string }) {
  const [data, setData] = useState<{ storeName: string; preparing: Row[]; ready: Row[] } | null>(null)
  const [kds, setKds] = useState<KdsSettings>(KDS_DEFAULTS)
  const [flash, setFlash] = useState<string | null>(null)
  const [, tick] = useState(0)
  const prevReady = useRef<Set<string>>(new Set())
  const load = useCallback(() => api('/orders/ods', { token }).then((d) => {
    const fresh = d.ready.find((r: Row) => !prevReady.current.has(r.id))
    if (fresh && prevReady.current.size) { setFlash(fresh.number); beep(3); setTimeout(() => setFlash(null), 6000) }
    prevReady.current = new Set(d.ready.map((r: Row) => r.id))
    setData(d)
  }).catch(() => {}), [token])
  const loadSettings = useCallback(() => api<{ kds?: KdsSettings }>('/orders/settings', { token }).then((s) => setKds(kdsSettings(s.kds))).catch(() => {}), [token])
  useEffect(() => {
    void load()
    void loadSettings()
    const t = setInterval(load, 30000)
    const c = setInterval(() => tick((n) => n + 1), 30000)
    return () => { clearInterval(t); clearInterval(c) }
  }, [load, loadSettings])
  useRealtime(token, (e) => {
    if (e.type.startsWith('order.') || e.type === 'bill.changed' || e.type === 'invoice.created') void load()
    if (e.type === 'settings.changed') { if (e.data?.settings?.kds) setKds(kdsSettings(e.data.settings.kds)); else void loadSettings() }
  })

  const view = kds.odsView
  const g = GRID[view.grid] ?? GRID.standard
  const pay = (r: Row, onDark = false) => kds.odsShowPayment && r.paid !== null && (
    <span className={cx('shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-base font-extrabold uppercase', r.paid ? (onDark ? 'bg-white/25 text-white' : 'bg-success-soft text-success') : 'bg-danger text-white')}>{r.paid ? 'Paid' : 'Pay at counter'}</span>
  )
  const who = (r: Row) => r.customerName || (r.tableName ? `Table ${r.tableName}` : '')

  return (
    <ThemeRoot theme="kds" className="flex h-dvh flex-col overflow-hidden" accent="#f97316">
      <header className="flex h-20 items-center justify-between px-10"><span className="font-display text-3xl font-extrabold">{data?.storeName}</span><span className="text-xl text-muted">{new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span></header>
      <div className="grid min-h-0 flex-1 grid-cols-2 gap-6 p-6 pt-0">
        <section className="flex min-h-0 flex-col rounded-[36px] bg-surface p-8">
          <h2 className="mb-6 font-display text-4xl font-extrabold text-warning">Preparing <span className="text-2xl text-muted">{data?.preparing.length ?? ''}</span></h2>
          {view.layout === 'list' ? (
            <ul className="grid grid-cols-1 content-start gap-2 overflow-hidden">
              {data?.preparing.map((r) => (
                <li key={r.id} className="flex min-w-0 items-center gap-5 rounded-2xl bg-surface-2 px-5 py-3">
                  <span className={cx('font-display font-extrabold tabular', view.grid === 'large' ? 'text-6xl' : view.grid === 'compact' ? 'text-3xl' : 'text-4xl')}>{r.number}</span>
                  <span className="min-w-0 flex-1 truncate text-xl font-semibold text-muted">{who(r)}</span>
                  {pay(r)}
                  <span className="shrink-0 text-lg text-muted">{minutesSince(r.createdAt)} min</span>
                </li>
              ))}
            </ul>
          ) : (
            <div className={cx('grid content-start gap-4 overflow-hidden', g.prep)}>
              {data?.preparing.map((r) => <div key={r.id} className={cx('rounded-3xl bg-surface-2 text-center font-display font-extrabold', g.prepText)}>{r.number}{(kds.odsShowPayment && r.paid === false) && <div className="mt-1 text-sm font-bold text-danger">Pay at counter</div>}</div>)}
            </div>
          )}
        </section>
        <section className="flex min-h-0 flex-col rounded-[36px] bg-success-soft p-8">
          <h2 className="mb-6 font-display text-4xl font-extrabold text-success">Ready — please collect</h2>
          {view.layout === 'list' ? (
            <ul className="grid grid-cols-1 content-start gap-3 overflow-hidden">
              {data?.ready.map((r) => (
                <li key={r.id} className="flex min-w-0 items-center gap-5 rounded-2xl bg-success px-6 py-4 text-white shadow-xl">
                  <span className={cx('font-display font-extrabold tabular', view.grid === 'large' ? 'text-7xl' : view.grid === 'compact' ? 'text-4xl' : 'text-5xl')}>{r.number}</span>
                  <span className="min-w-0 flex-1 truncate text-2xl font-bold">{who(r)}</span>
                  {pay(r, true)}
                </li>
              ))}
            </ul>
          ) : (
            <div className={cx('grid content-start gap-4 overflow-hidden', g.ready)}>
              {data?.ready.map((r) => (
                <div key={r.id} className={cx('rounded-3xl bg-success text-center font-display font-extrabold text-white shadow-xl', g.readyText)}>
                  {r.number}
                  {r.customerName && <div className="mt-1 text-xl font-bold opacity-90">{r.customerName}</div>}
                  {kds.odsShowPayment && r.paid === false && <div className="mt-2 text-lg font-bold">Pay at counter</div>}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
      {flash && <div className="fixed inset-0 z-50 grid place-items-center bg-success/95 text-white"><div className="text-center"><div className="text-4xl font-bold">Order ready</div><div className="animate-pulse font-display text-[14rem] font-extrabold leading-none">{flash}</div></div></div>}
    </ThemeRoot>
  )
}
