'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { MonitorSmartphone } from 'lucide-react'
import { AuthShell } from '@/components/auth-shell'
import { Button } from '@/components/ui'
import { api, claimsOf, getToken, setToken } from '@/lib/api'

const PATHS: Record<string, string> = { POS: '/pos', MOBILE_POS: '/pos', KIOSK: '/kiosk', KDS: '/kds', ODS: '/ods', DISPLAY: '/pos/display' }

/** A screen becomes a POS / kiosk / KDS / display by entering the 6-digit code from Admin → Devices. */
export default function PairPage() {
  const router = useRouter()
  const [digits, setDigits] = useState(['', '', '', '', '', ''])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [current, setCurrent] = useState<Record<string, any> | null>(null)
  const refs = useRef<(HTMLInputElement | null)[]>([])
  useEffect(() => setCurrent(claimsOf(getToken('device'))), [])

  async function pair(code: string) {
    setBusy(true)
    setError(null)
    try {
      const r = await api<{ token: string; device: { type: string }; path: string }>('/identity/devices/pair', { body: { code, userAgent: navigator.userAgent } })
      setToken('device', r.token)
      setToken('staff', null)
      router.push(r.path || PATHS[r.device.type] || '/pos')
    } catch (e) {
      setError((e as Error).message)
      setDigits(['', '', '', '', '', ''])
      refs.current[0]?.focus()
      setBusy(false)
    }
  }

  function onDigit(i: number, v: string) {
    const clean = v.replace(/\D/g, '')
    if (clean.length > 1) {
      const all = clean.slice(0, 6).split('')
      const next = [...digits]
      all.forEach((d, k) => { if (i + k < 6) next[i + k] = d })
      setDigits(next)
      if (next.every(Boolean)) void pair(next.join(''))
      else refs.current[Math.min(5, i + all.length)]?.focus()
      return
    }
    const next = [...digits]
    next[i] = clean
    setDigits(next)
    if (clean && i < 5) refs.current[i + 1]?.focus()
    if (next.every(Boolean)) void pair(next.join(''))
  }

  return (
    <AuthShell title="Pair this device" subtitle="In the admin portal open Devices → Add device, then type the 6-digit code shown there.">
      {current && (
        <div className="mb-6 flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface-2 p-4">
          <div className="flex items-center gap-3"><MonitorSmartphone className="size-6 text-primary" /><div><div className="text-sm font-bold">Paired as {current.name}</div><div className="text-xs text-muted">{current.dtype}</div></div></div>
          <Button size="sm" onClick={() => router.push(PATHS[current.dtype] ?? '/pos')}>Open</Button>
        </div>
      )}
      <div className="flex justify-between gap-2">
        {digits.map((d, i) => (
          <input key={i} ref={(el) => { refs.current[i] = el }} value={d} inputMode="numeric" autoComplete="one-time-code" maxLength={6} aria-label={`Digit ${i + 1}`} autoFocus={i === 0} disabled={busy}
            onChange={(e) => onDigit(i, e.target.value)} onKeyDown={(e) => { if (e.key === 'Backspace' && !digits[i] && i > 0) refs.current[i - 1]?.focus() }}
            className="h-16 w-full min-w-0 rounded-2xl border-2 border-line bg-surface text-center font-display text-3xl font-extrabold outline-none transition focus:border-primary focus:ring-4 focus:ring-primary/15" />
        ))}
      </div>
      {error && <div className="mt-4 rounded-xl bg-danger-soft px-4 py-3 text-sm font-medium text-danger">{error}</div>}
      {busy && <p className="mt-4 text-sm text-muted">Pairing…</p>}
      {current && <button className="mt-8 text-sm font-semibold text-muted underline" onClick={() => { setToken('device', null); setToken('staff', null); setCurrent(null) }}>Unpair this device</button>}
    </AuthShell>
  )
}
