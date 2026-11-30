'use client'

import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { Activity, Settings, Building2, CreditCard, Gauge, Layers, MonitorSmartphone, ScrollText, ShieldCheck, UserCog } from 'lucide-react'
import { Logo } from '@/components/marketing'
import { PortalShell } from '@/components/portal-shell'
import { ThemeRoot } from '@/components/theme'
import { Badge, Spinner, useUI } from '@/components/ui'
import { claimsOf, getToken, setToken } from '@/lib/api'
import { useData } from '@/lib/hooks'
import { useRealtime } from '@/lib/socket'
import { SuperCtx, useSuperAppearance } from './session'


function Shell({ token, name, children }: { token: string; name: string; children: ReactNode }) {
  const router = useRouter()
  const { toast } = useUI()
  const { data: bstats, reload } = useData<any>('/billing/super/stats', token)
  useRealtime(token, (e) => {
    if (e.type === 'merchant.created') toast(`New restaurant: ${e.data.name}`, 'info')
    if (e.type === 'lead.created') toast(`New demo request from ${e.data.name}`, 'info')
    if (e.type === 'billing.request') toast('A restaurant asked for a plan change', 'info')
    if (['lead.created', 'billing.request', 'subscription.changed'].includes(e.type)) void reload()
  })
  const pendingBadge = (n?: number) => (n ? <Badge tone="primary" className="!px-2 !py-0.5 text-[10px]">{n}</Badge> : undefined)
  return (
    <PortalShell
      brand={<span className="flex items-center gap-2"><Logo size="sm" /></span>}
      nav={[
        { items: [{ href: '/super', label: 'Overview', icon: Gauge, exact: true }] },
        { title: 'Customers', items: [{ href: '/super/merchants', label: 'Restaurants', icon: Building2 }, { href: '/super/billing', label: 'Billing & requests', icon: CreditCard, badge: pendingBadge((bstats?.openRequests ?? 0) + (bstats?.newLeads ?? 0)) }] },
        { title: 'Product', items: [{ href: '/super/plans', label: 'Plans & features', icon: Layers }] },
        { title: 'Platform', items: [{ href: '/super/users', label: 'Super admins', icon: UserCog }, { href: '/super/devices', label: 'All devices', icon: MonitorSmartphone }, { href: '/super/audit', label: 'Audit log', icon: ScrollText }, { href: '/super/health', label: 'System health', icon: Activity }, { href: '/super/settings', label: 'Settings', icon: Settings }] },
      ]}
      user={{ name, sub: 'Super admin' }}
      onSignOut={() => { setToken('user', null); setToken('support', null); router.push('/login') }}
      footer={<div className="mx-3 mb-3 flex items-center gap-2 rounded-xl border border-line px-3 py-2 text-xs text-muted"><ShieldCheck className="size-4 text-primary" />Full platform access</div>}
    >
      {children}
    </PortalShell>
  )
}

export default function SuperLayout({ children }: { children: ReactNode }) {
  const router = useRouter()
  const [session, setSession] = useState<{ token: string; name: string } | null>(null)
  const appearance = useSuperAppearance()
  useEffect(() => {
    const t = getToken('user')
    const c = claimsOf(t)
    if (!t || !c) return router.replace('/login')
    if (c.role !== 'super_admin') return router.replace('/admin')
    setSession({ token: t, name: c.name })
    const onUnauth = () => { setToken('user', null); router.replace('/login') }
    window.addEventListener('rp:unauthorized', onUnauth)
    return () => window.removeEventListener('rp:unauthorized', onUnauth)
  }, [router])
  return (
    <ThemeRoot theme="super" appearance={appearance}>
      {session ? <SuperCtx.Provider value={session}><Shell token={session.token} name={session.name}>{children}</Shell></SuperCtx.Provider> : <Spinner className="min-h-dvh" />}
    </ThemeRoot>
  )
}
