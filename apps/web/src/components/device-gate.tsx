'use client'

import Link from 'next/link'
import type { ReactNode } from 'react'
import { MonitorSmartphone } from 'lucide-react'
import { claimsOf } from '@/lib/api'
import { useToken } from '@/lib/hooks'
import { ThemeRoot, type PortalTheme } from './theme'
import { Button, Spinner } from './ui'

/**
 * Screens that run on a paired device (kiosk, KDS, order display, customer display).
 * An owner/manager signed in on this browser may also open them for testing,
 * and so may a super admin in a "log in as" support session (no pairing needed).
 */
export function DeviceGate({ types, theme, label, children }: { types: string[]; theme: PortalTheme; label: string; children: (token: string, claims: Record<string, any>) => ReactNode }) {
  const device = useToken('device')
  const user = useToken('user')
  const support = useToken('support')
  if (device === undefined || user === undefined || support === undefined) return <ThemeRoot theme={theme}><Spinner className="min-h-dvh" /></ThemeRoot>
  const dc = claimsOf(device)
  if (device && dc && types.includes(dc.dtype)) return <>{children(device, dc)}</>
  const spc = claimsOf(support)
  if (support && spc?.mid) return <>{children(support, spc)}</>
  const uc = claimsOf(user)
  if (user && uc && ['owner', 'manager'].includes(uc.role) && uc.mid) return <>{children(user, uc)}</>
  return (
    <ThemeRoot theme={theme} className="grid min-h-dvh place-items-center p-6">
      <div className="max-w-md text-center">
        <span className="mx-auto grid size-16 place-items-center rounded-3xl bg-primary-soft text-primary"><MonitorSmartphone className="size-8" /></span>
        <h1 className="mt-5 font-display text-3xl font-extrabold">Pair this screen as a {label}</h1>
        <p className="mt-3 text-muted">In the admin portal open <b>Devices → Add device → {label}</b> and enter the code on this screen.</p>
        <div className="mt-6 flex justify-center gap-3"><Link href="/pair"><Button size="lg">Pair this device</Button></Link><Link href="/login"><Button size="lg" variant="secondary">Owner sign in</Button></Link></div>
      </div>
    </ThemeRoot>
  )
}
