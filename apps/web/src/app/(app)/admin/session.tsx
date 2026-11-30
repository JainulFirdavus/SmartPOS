'use client'

import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import type { Entitlements, FeatureKey } from '@rp/common/features'
import { api, claimsOf, getToken, setToken } from '@/lib/api'
import { useRealtime, type RealtimeEvent } from '@/lib/socket'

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
  support: boolean
  /** Subscribe to realtime events for this restaurant. Returns an unsubscribe function. */
  on: (fn: (e: RealtimeEvent) => void) => () => void
  currency: string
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

  const refresh = useCallback(async () => {
    if (!token) return
    try {
      const [m, e, s] = await Promise.all([api<Me>('/identity/me', { token }), api<Entitlements>('/billing/entitlements', { token }), api<{ currency: string }>('/orders/settings', { token }).catch(() => ({ currency: 'MYR' }))])
      setMe(m)
      setEnt(e)
      setCurrency(s.currency)
    } catch {
      setToken(support ? 'support' : 'user', null)
      router.replace('/login')
    }
  }, [token, support, router])
  useEffect(() => { void refresh() }, [refresh])

  useEffect(() => {
    const onUnauthorized = () => {
      setToken(support ? 'support' : 'user', null)
      router.replace('/login')
    }
    window.addEventListener('rp:unauthorized', onUnauthorized)
    return () => window.removeEventListener('rp:unauthorized', onUnauthorized)
  }, [router, support])

  const signOut = useCallback(() => {
    if (support) {
      setToken('support', null)
      router.push('/super/merchants')
      return
    }
    setToken('user', null)
    router.push('/login')
  }, [support, router])

  const on = useCallback((fn: (e: RealtimeEvent) => void) => {
    listeners.add(fn)
    return () => { listeners.delete(fn) }
  }, [])

  const ctx: Ctx | null = token && me && ent ? { token, me, ent, has: (f) => ent.active && ent.features.includes(f), refresh, signOut, support, on, currency } : null

  useRealtime(token, (e) => {
    if (e.type === 'subscription.changed' || e.type === 'merchant.changed') void refresh()
    if (e.type === 'settings.changed' && e.data?.settings?.currency) setCurrency(e.data.settings.currency)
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
