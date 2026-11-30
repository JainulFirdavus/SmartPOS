'use client'

import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import type { Entitlements, FeatureKey } from '@rp/common/features'
import { api, claimsOf, getToken, setToken } from '@/lib/api'
import { useRealtime, type RealtimeEvent } from '@/lib/socket'
import { DEFAULT_APPEARANCE, type Appearance } from '@/components/theme'

export type Merchant = { id: string; name: string; slug: string; email: string | null; phone: string | null; address: string | null; timezone: string; status: string; legalName?: string | null; registrationNo?: string | null }
export type Outlet = { id: string; name: string; address: string | null; phone: string | null; isActive: boolean }
type Me = { user: { id: string; name: string; role: string; email: string | null }; merchant: Merchant; outlets: Outlet[]; impersonating: string | null }

type Ctx = {
  token: string
  me: Me
  ent: Entitlements
  has: (f: FeatureKey) => boolean
  refresh: () => Promise<void>
  signOut: () => void
  /** Super admin "log in as" session: every feature unlocked, plan limits bypassed. */
  support: boolean
  /** Subscribe to realtime events for this restaurant. Returns an unsubscribe function. */
  on: (fn: (e: RealtimeEvent) => void) => () => void
  currency: string
  /** Admin dashboard look (Settings → Appearance). `previewAppearance` shows a change live before saving. */
  appearance: Appearance
  previewAppearance: (a: Appearance | null) => void
  /** Branch shown in dashboard / orders / invoices / reports. null = all branches. */
  branch: string | null
  setBranch: (id: string | null) => void
  /** `outletId=…` for API calls, or '' for all branches. */
  branchQs: string
  /** More than one branch and this session may switch between them (a branch-bound manager may not). */
  multiBranch: boolean
  outletName: (id: string | null | undefined) => string
}

const AdminCtx = createContext<Ctx | null>(null)
export const useAdmin = () => {
  const c = useContext(AdminCtx)
  if (!c) throw new Error('useAdmin outside the admin portal')
  return c
}

const listeners = new Set<(e: RealtimeEvent) => void>()

export function AdminSessionProvider({ children, fallback, onEvent }: { children: ReactNode; fallback: ReactNode; onEvent?: (e: RealtimeEvent, ctx: Ctx) => void }) {
  const router = useRouter()
  const [token, setTok] = useState<string | null>(null)
  const [support, setSupport] = useState(false)
  const [me, setMe] = useState<Me | null>(null)
  const [ent, setEnt] = useState<Entitlements | null>(null)
  const [currency, setCurrency] = useState('MYR')
  const [appearance, setAppearance] = useState<Appearance>(DEFAULT_APPEARANCE.admin)
  const [preview, setPreview] = useState<Appearance | null>(null)
  const [branch, setBranchState] = useState<string | null>(null)

  useEffect(() => {
    const sup = getToken('support')
    const usr = getToken('user')
    const t = sup ?? usr
    const c = claimsOf(t)
    if (!t || !c) return router.replace('/login')
    if (c.role === 'super_admin' && !c.mid) return router.replace('/super')
    if (!['owner', 'manager', 'super_admin'].includes(c.role)) return router.replace('/login')
    setSupport(!!sup)
    setTok(t)
  }, [router])

  /** Leaving a support session goes back to that restaurant in the super admin portal (or /login when it was a normal sign-in). */
  const leave = useCallback(() => {
    if (support) {
      const mid = claimsOf(token)?.mid
      setToken('support', null)
      router.replace(getToken('user') ? (mid ? `/super/merchants/${mid}` : '/super/merchants') : '/login')
      return
    }
    setToken('user', null)
    router.replace('/login')
  }, [support, token, router])

  const refresh = useCallback(async () => {
    if (!token) return
    try {
      const [m, e, s] = await Promise.all([api<Me>('/identity/me', { token }), api<Entitlements>('/billing/entitlements', { token }), api<{ currency: string; appearance?: { admin?: Appearance } }>('/orders/settings', { token }).catch(() => ({ currency: 'MYR', appearance: undefined }))])
      setMe(m)
      setEnt(e)
      setCurrency(s.currency)
      if (s.appearance?.admin) setAppearance(s.appearance.admin)
    } catch {
      leave()
    }
  }, [token, leave])
  useEffect(() => { void refresh() }, [refresh])

  useEffect(() => {
    window.addEventListener('rp:unauthorized', leave)
    return () => window.removeEventListener('rp:unauthorized', leave)
  }, [leave])

  const signOut = leave

  const on = useCallback((fn: (e: RealtimeEvent) => void) => {
    listeners.add(fn)
    return () => { listeners.delete(fn) }
  }, [])

  // Remember the chosen branch per restaurant in this browser; drop it if that outlet no longer exists.
  const branchKey = me ? `rp.branch.${me.merchant.id}` : null
  useEffect(() => {
    if (!branchKey || !me) return
    let saved: string | null = null
    try { saved = localStorage.getItem(branchKey) } catch { /* storage blocked */ }
    setBranchState(saved && me.outlets.some((o) => o.id === saved) ? saved : null)
  }, [branchKey, me])
  const setBranch = useCallback((id: string | null) => {
    setBranchState(id)
    try { if (branchKey) { if (id) localStorage.setItem(branchKey, id); else localStorage.removeItem(branchKey) } } catch { /* storage blocked */ }
  }, [branchKey])
  // A branch manager's session is tied to one outlet; the server enforces the same rule.
  const boundOutlet: string | null = claimsOf(token)?.oid ?? null
  const shownBranch = boundOutlet ?? branch

  const ctx: Ctx | null = token && me && ent ? {
    token, me, ent, has: (f) => support || (ent.active && ent.features.includes(f)), refresh, signOut, support, on, currency, appearance: preview ?? appearance, previewAppearance: setPreview,
    branch: shownBranch,
    setBranch,
    branchQs: shownBranch ? `outletId=${shownBranch}` : '',
    multiBranch: !boundOutlet && me.outlets.length > 1,
    outletName: (id) => me.outlets.find((o) => o.id === id)?.name ?? 'Unknown branch',
  } : null

  useRealtime(token, (e) => {
    if (e.type === 'subscription.changed' || e.type === 'merchant.changed') void refresh()
    if (e.type === 'settings.changed' && e.data?.settings?.currency) setCurrency(e.data.settings.currency)
    if (e.type === 'settings.changed' && e.data?.settings?.appearance?.admin) setAppearance(e.data.settings.appearance.admin)
    listeners.forEach((fn) => fn(e))
    if (ctx) onEvent?.(e, ctx)
  }, { enabled: !!token })

  if (!ctx) return <>{fallback}</>
  return <AdminCtx.Provider value={ctx}>{children}</AdminCtx.Provider>
}

/** Re-runs `fn` whenever one of the event types arrives (used by pages to refresh their data live). */
export function useAdminEvents(types: string[], fn: (e: RealtimeEvent) => void) {
  const { on } = useAdmin()
  const key = types.join(',')
  useEffect(() => on((e) => { if (key.split(',').some((t) => e.type === t || (t.endsWith('*') && e.type.startsWith(t.slice(0, -1))))) fn(e) }), [on, key, fn])
}
