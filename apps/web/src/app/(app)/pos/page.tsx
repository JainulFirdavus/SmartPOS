'use client'

import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import { Delete, Lock, MonitorSmartphone } from 'lucide-react'
import { ThemeRoot } from '@/components/theme'
import { Button, Spinner } from '@/components/ui'
import { api, claimsOf, getToken, setToken } from '@/lib/api'
import { useToken } from '@/lib/hooks'
import { BRAND, cx } from '@/lib/format'
import Terminal from './terminal'

/**
 * POS entry: the screen must be a paired device (or an owner/manager testing in their browser,
 * or a super admin in a "log in as" support session),
 * then staff sign in with their PIN. PIN sessions last a shift (14 h) or until "Lock".
 */
export default function PosPage() {
  const device = useToken('device')
  const staff = useToken('staff')
  const user = useToken('user')
  const support = useToken('support')
  const [deviceInfo, setDeviceInfo] = useState<{ name: string; merchant: string } | null>(null)
  const [error, setError] = useState<string | null>(null)

  const dc = claimsOf(device ?? null)
  const sc = claimsOf(staff ?? null)
  const uc = claimsOf(user ?? null)
  const spc = claimsOf(support ?? null)
  const devicePos = dc && ['POS', 'MOBILE_POS'].includes(dc.dtype)
  // Support session first: a super admin's own user token has no restaurant.
  const ownerToken = support && spc?.mid ? support : uc && uc.mid && ['owner', 'manager'].includes(uc.role) ? user : null
  const ownerMode = !devicePos && !!ownerToken

  useEffect(() => {
    if (!device || !devicePos) return
    api('/identity/me', { token: device })
      .then((r) => setDeviceInfo({ name: r.device.name, merchant: r.merchant.name }))
      .catch((e) => {
        if (e.status === 401) { setToken('device', null); setToken('staff', null) }
        else setError(e.message)
      })
  }, [device, devicePos])

  if (device === undefined || staff === undefined || user === undefined || support === undefined) return <ThemeRoot theme="pos"><Spinner className="min-h-dvh" /></ThemeRoot>

  if (!devicePos && !ownerMode) {
    return (
      <ThemeRoot theme="pos" className="grid min-h-dvh place-items-center p-6">
        <div className="max-w-md text-center">
          <span className="mx-auto grid size-16 place-items-center rounded-3xl bg-primary-soft text-primary"><MonitorSmartphone className="size-8" /></span>
          <h1 className="mt-5 font-display text-3xl font-extrabold">This screen is not a POS yet</h1>
          <p className="mt-3 text-muted">{dc ? `It is paired as a ${dc.dtype}. ` : ''}In the admin portal open <b>Devices → Add device → POS</b>, then enter the code here.</p>
          <div className="mt-6 flex justify-center gap-3"><Link href="/pair"><Button size="lg">Pair this device</Button></Link><Link href="/login"><Button size="lg" variant="secondary">Owner sign in</Button></Link></div>
        </div>
      </ThemeRoot>
    )
  }

  // Owner/manager testing without a paired device uses their own session.
  if (ownerMode) return <Terminal token={ownerToken!} mode="owner" deviceType="POS" onLock={() => {}} />

  const staffValid = sc && sc.did === dc!.sub
  if (!staffValid) return <PinPad deviceToken={device!} deviceName={deviceInfo?.name ?? dc!.name} merchant={deviceInfo?.merchant ?? ''} error={error} />
  return <Terminal token={staff!} mode="staff" deviceType={dc!.dtype} deviceId={dc!.sub} onLock={() => setToken('staff', null)} />
}

function PinPad({ deviceToken, deviceName, merchant, error: outerError }: { deviceToken: string; deviceName: string; merchant: string; error: string | null }) {
  const [pin, setPin] = useState('')
  const [error, setError] = useState<string | null>(outerError)
  const [busy, setBusy] = useState(false)
  const [shake, setShake] = useState(false)
  const [now, setNow] = useState<Date | null>(null)
  useEffect(() => {
    setNow(new Date())
    const t = setInterval(() => setNow(new Date()), 15000)
    return () => clearInterval(t)
  }, [])

  const submit = useCallback(async (value: string) => {
    setBusy(true)
    setError(null)
    try {
      const r = await api<{ token: string }>('/identity/auth/pin', { body: { pin: value }, token: deviceToken })
      setToken('staff', r.token)
    } catch (e) {
      setError((e as Error).message)
      setShake(true)
      setTimeout(() => setShake(false), 400)
      setPin('')
      if ((e as { status?: number }).status === 401 && /paired|removed/i.test((e as Error).message)) { setToken('device', null) }
    } finally {
      setBusy(false)
    }
  }, [deviceToken])

  const press = (k: string) => {
    if (busy) return
    if (k === 'del') return setPin((p) => p.slice(0, -1))
    if (k === 'ok') return pin.length >= 4 && void submit(pin)
    const next = (pin + k).slice(0, 6)
    setPin(next)
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) press(e.key)
      else if (e.key === 'Backspace') press('del')
      else if (e.key === 'Enter') press('ok')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <ThemeRoot theme="pos" className="grid min-h-dvh lg:grid-cols-2">
      <div className="relative hidden flex-col justify-between overflow-hidden bg-gradient-to-br from-[#1a1d24] to-[#0b0c0f] p-12 lg:flex">
        <div className="absolute -right-20 -top-20 size-80 rounded-full bg-primary/20 blur-3xl" />
        <div className="relative font-display text-xl font-extrabold">{BRAND.name} <span className="text-primary">POS</span></div>
        <div className="relative">
          <div className="font-display text-7xl font-extrabold tabular">{now?.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
          <div className="mt-2 text-lg text-muted">{now?.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })}</div>
          <div className="mt-10 text-sm text-muted">{merchant}<br />{deviceName}</div>
        </div>
      </div>
      <div className="grid place-items-center p-6">
        <div className="w-full max-w-xs">
          <div className="text-center">
            <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-primary-soft text-primary"><Lock className="size-6" /></span>
            <h1 className="mt-4 font-display text-2xl font-extrabold">Enter your PIN</h1>
            <p className="mt-1 text-sm text-muted lg:hidden">{merchant} · {deviceName}</p>
          </div>
          <div className={cx('my-7 flex justify-center gap-3', shake && 'animate-[shake_.4s]')}>
            {Array.from({ length: Math.max(4, pin.length) }).map((_, i) => <span key={i} className={cx('size-4 rounded-full border-2 transition', i < pin.length ? 'border-primary bg-primary' : 'border-line')} />)}
          </div>
          <div className="grid grid-cols-3 gap-3">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', '0', 'ok'].map((k) => (
              <button key={k} onClick={() => press(k)} disabled={busy} className={cx('no-select h-18 rounded-2xl font-display text-2xl font-bold transition active:scale-95', k === 'ok' ? 'bg-primary text-on-primary' : 'bg-surface-2 hover:bg-line')} style={{ height: 72 }}>
                {k === 'del' ? <Delete className="mx-auto size-6" /> : k === 'ok' ? 'Go' : k}
              </button>
            ))}
          </div>
          {error && <div className="mt-5 rounded-xl bg-danger-soft px-4 py-3 text-center text-sm font-semibold text-danger">{error}</div>}
          <p className="mt-6 text-center text-xs text-muted">Forgot your PIN? Ask a manager to reset it in Staff & roles.</p>
        </div>
      </div>
    </ThemeRoot>
  )
}
