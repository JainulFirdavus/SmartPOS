'use client'

import Link from 'next/link'
import type { ReactNode } from 'react'
import { BarChart3, BookOpen, Boxes, ClipboardList, CreditCard, ExternalLink, FileText, Gift, Heart, LayoutDashboard, MonitorSmartphone, Palette, QrCode, Settings, ShieldCheck, SlidersHorizontal, Store, UtensilsCrossed, Users, Vault } from 'lucide-react'
import { Logo } from '@/components/marketing'
import { PortalShell, type NavGroup } from '@/components/portal-shell'
import { DEFAULT_APPEARANCE, ThemeRoot } from '@/components/theme'
import { Badge, Spinner, useUI } from '@/components/ui'
import { beep } from '@/lib/hooks'
import { AdminSessionProvider, useAdmin } from './session'

/** Screens a support session can open directly, without pairing a device. */
const SCREENS = [
  { href: '/pos', label: 'POS' },
  { href: '/kds', label: 'Kitchen' },
  { href: '/ods', label: 'Order display' },
  { href: '/kiosk', label: 'Kiosk' },
  { href: '/pos/display', label: 'Customer display' },
]

function Shell({ children }: { children: ReactNode }) {
  const { me, ent, has, signOut, support } = useAdmin()
  const nav: NavGroup[] = [
    { items: [{ href: '/admin', label: 'Dashboard', icon: LayoutDashboard, exact: true }, { href: '/admin/orders', label: 'Live orders', icon: ClipboardList }] },
    { title: 'Menu', items: [
      { href: '/admin/menu', label: 'Menu & dishes', icon: UtensilsCrossed, exact: true },
      { href: '/admin/menu/options', label: 'Options & add-ons', icon: SlidersHorizontal },
      { href: '/admin/menu/qr', label: 'QR menu', icon: BookOpen },
      { href: '/admin/menu/design', label: 'QR menu design', icon: Palette },
      { href: '/admin/promotions', label: 'Promotions', icon: Gift },
    ] },
    { title: 'Floor', items: [{ href: '/admin/tables', label: 'Tables & QR codes', icon: QrCode }, { href: '/admin/devices', label: 'Devices', icon: MonitorSmartphone }] },
    { title: 'Sales', items: [
      { href: '/admin/invoices', label: 'Invoices', icon: FileText },
      { href: '/admin/drawer', label: 'Cash drawer & shifts', icon: Vault },
      { href: '/admin/reports', label: 'Reports', icon: BarChart3 },
      { href: '/admin/customers', label: 'Customers & loyalty', icon: Heart, locked: !has('crm') },
      { href: '/admin/inventory', label: 'Inventory', icon: Boxes, locked: !has('inventory') },
    ] },
    { title: 'Business', items: [
      { href: '/admin/staff', label: 'Staff & roles', icon: Users },
      { href: '/admin/outlets', label: 'Outlets', icon: Store },
      { href: '/admin/settings', label: 'Settings', icon: Settings },
      { href: '/admin/billing', label: 'Plan & billing', icon: CreditCard, badge: <Badge tone={ent.active ? (ent.status === 'trial' ? 'warning' : 'success') : 'danger'} className="!px-2 !py-0.5 text-[10px]">{ent.status === 'trial' ? 'Trial' : ent.planName}</Badge> },
      { href: '/admin/activity', label: 'Activity log', icon: ShieldCheck },
    ] },
  ]
  const banner = (
    <>
      {support && (
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 bg-[#0b1120] px-4 py-2 text-sm text-white">
          <span>Support view of <b>{me.merchant.name}</b> · full access, plan limits bypassed</span>
          <span className="flex flex-wrap gap-1.5">
            {SCREENS.map((sc) => <a key={sc.href} href={sc.href} target="_blank" rel="noreferrer" className="rounded-lg bg-white/10 px-2.5 py-1 text-xs font-semibold hover:bg-white/20">{sc.label}</a>)}
          </span>
          <button onClick={signOut} className="rounded-lg bg-white/15 px-3 py-1 text-xs font-bold hover:bg-white/25">Exit support view</button>
        </div>
      )}
      {!ent.active && <div className="bg-danger px-4 py-2 text-center text-sm font-semibold text-white">Your subscription is not active — selling screens are paused{support ? ' for staff (support view still works)' : ''}. <Link href="/admin/billing" className="underline">Renew now</Link></div>}
      {ent.active && ent.status === 'trial' && ent.trialEndsAt && <div className="bg-primary-soft px-4 py-2 text-center text-sm font-semibold text-primary-deep">Free trial · {Math.max(0, Math.ceil((new Date(ent.trialEndsAt).getTime() - Date.now()) / 864e5))} days left on {ent.planName}. <Link href="/admin/billing" className="underline">Choose a plan</Link></div>}
    </>
  )
  return (
    <PortalShell
      brand={<Logo size="sm" />}
      nav={nav}
      user={{ name: me.user.name, sub: me.merchant.name }}
      onSignOut={signOut}
      banner={banner}
      footer={<div className="px-3 pb-3"><a href={`/menu/${me.merchant.slug}`} target="_blank" rel="noreferrer" className="flex items-center justify-between rounded-xl border border-line px-3 py-2.5 text-sm font-semibold hover:bg-surface-2">View QR menu <ExternalLink className="size-4 text-muted" /></a></div>}
    >
      {children}
    </PortalShell>
  )
}

function Notifier({ children }: { children: ReactNode }) {
  const { toast } = useUI()
  return (
    <AdminSessionProvider
      fallback={<ThemeRoot theme="admin" appearance={DEFAULT_APPEARANCE.admin}><Spinner className="min-h-dvh" label="Loading your restaurant…" /></ThemeRoot>}
      onEvent={(e) => {
        if (e.type === 'order.created' && e.data?.order?.status === 'pending') {
          beep(2)
          toast(`New ${e.data.order.channel === 'KIOSK' ? 'kiosk' : 'QR'} order #${e.data.order.number}${e.data.order.tableName ? ` · ${e.data.order.tableName}` : ''}`, 'info')
        }
        if (e.type === 'table.call') toast(`${e.data.tableName}: ${e.data.reason === 'bill' ? 'asks for the bill' : 'calls a waiter'}`, 'warning')
      }}
    >
      <Themed><Shell>{children}</Shell></Themed>
    </AdminSessionProvider>
  )
}

/** The restaurant's chosen look: Aurora or Classic, light / dark / auto, accent colour (Settings → Appearance). */
function Themed({ children }: { children: ReactNode }) {
  const { appearance } = useAdmin()
  return <ThemeRoot theme="admin" appearance={appearance}>{children}</ThemeRoot>
}

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <Notifier>{children}</Notifier>
}
