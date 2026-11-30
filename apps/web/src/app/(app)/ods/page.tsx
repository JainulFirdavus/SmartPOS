'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { DeviceGate } from '@/components/device-gate'
import { ThemeRoot } from '@/components/theme'
import { api } from '@/lib/api'
import { beep } from '@/lib/hooks'
import { useRealtime } from '@/lib/socket'

type Row = { id: string; number: string; customerName: string | null; tableName: string | null }

/** Order display (pickup screen): "Preparing" and "Ready" numbers, ready numbers flash and chime. */
export default function OdsPage() {
  return <DeviceGate types={['ODS']} theme="kds" label="Order display">{(token) => <Ods token={token} />}</DeviceGate>
}

function Ods({ token }: { token: string }) {
  const [data, setData] = useState<{ storeName: string; preparing: Row[]; ready: Row[] } | null>(null)
  const [flash, setFlash] = useState<string | null>(null)
  const prevReady = useRef<Set<string>>(new Set())
  const load = useCallback(() => api('/orders/ods', { token }).then((d) => {
    const fresh = d.ready.find((r: Row) => !prevReady.current.has(r.id))
    if (fresh && prevReady.current.size) { setFlash(fresh.number); beep(3); setTimeout(() => setFlash(null), 6000) }
    prevReady.current = new Set(d.ready.map((r: Row) => r.id))
    setData(d)
  }).catch(() => {}), [token])
  useEffect(() => {
    void load()
    const t = setInterval(load, 30000)
    return () => clearInterval(t)
  }, [load])
  useRealtime(token, (e) => { if (e.type.startsWith('order.')) void load() })

  return (
    <ThemeRoot theme="kds" className="flex h-dvh flex-col overflow-hidden" accent="#f97316">
      <header className="flex h-20 items-center justify-between px-10"><span className="font-display text-3xl font-extrabold">{data?.storeName}</span><span className="text-xl text-muted">{new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span></header>
      <div className="grid min-h-0 flex-1 grid-cols-2 gap-6 p-6 pt-0">
        <section className="flex min-h-0 flex-col rounded-[36px] bg-surface p-8">
          <h2 className="mb-6 font-display text-4xl font-extrabold text-warning">Preparing</h2>
          <div className="grid grid-cols-3 content-start gap-4 overflow-hidden">{data?.preparing.map((r) => <div key={r.id} className="rounded-3xl bg-surface-2 py-6 text-center font-display text-5xl font-extrabold">{r.number}</div>)}</div>
        </section>
        <section className="flex min-h-0 flex-col rounded-[36px] bg-success-soft p-8">
          <h2 className="mb-6 font-display text-4xl font-extrabold text-success">Ready — please collect</h2>
          <div className="grid grid-cols-2 content-start gap-4 overflow-hidden">{data?.ready.map((r) => <div key={r.id} className="rounded-3xl bg-success py-8 text-center font-display text-7xl font-extrabold text-white shadow-xl">{r.number}{r.customerName && <div className="mt-1 text-xl font-bold opacity-90">{r.customerName}</div>}</div>)}</div>
        </section>
      </div>
      {flash && <div className="fixed inset-0 z-50 grid place-items-center bg-success/95 text-white"><div className="text-center"><div className="text-4xl font-bold">Order ready</div><div className="animate-pulse font-display text-[14rem] font-extrabold leading-none">{flash}</div></div></div>}
    </ThemeRoot>
  )
}
