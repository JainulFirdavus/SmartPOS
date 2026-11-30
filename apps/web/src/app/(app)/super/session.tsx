'use client'

import { createContext, useContext, useEffect, useState } from 'react'
import type { useRouter } from 'next/navigation'
import { api, setToken } from '@/lib/api'
import { DEFAULT_APPEARANCE, setModeOverride, type Appearance } from '@/components/theme'

export const SuperCtx = createContext<{ token: string; name: string } | null>(null)
export const useSuper = () => useContext(SuperCtx)!

export const subTone = (s?: string) => (s === 'active' ? 'success' : s === 'trial' ? 'warning' : 'danger') as 'success' | 'warning' | 'danger'

/** Super admin "log in as": a 2-hour support session for the restaurant's admin portal. */
export async function impersonate(token: string, id: string, router: ReturnType<typeof useRouter>) {
  const r = await api<{ token: string }>(`/identity/super/merchants/${id}/impersonate`, { method: 'POST', token })
  setToken('support', r.token)
  router.push('/admin')
}

/* ---- Super admin portal look (saved in this browser; Settings → Appearance) ---- */

const SUPER_KEY = 'rp.super.appearance'
export function readSuperAppearance(): Appearance {
  try { return { ...DEFAULT_APPEARANCE.super, ...JSON.parse(localStorage.getItem(SUPER_KEY) || '{}') } } catch { return DEFAULT_APPEARANCE.super }
}
export function saveSuperAppearance(a: Appearance) {
  try { localStorage.setItem(SUPER_KEY, JSON.stringify(a)) } catch { /* ignore */ }
  setModeOverride('super', null)
  window.dispatchEvent(new Event('rp:super-appearance'))
}
export function useSuperAppearance() {
  const [a, setA] = useState<Appearance>(DEFAULT_APPEARANCE.super)
  useEffect(() => {
    const read = () => setA(readSuperAppearance())
    read()
    window.addEventListener('rp:super-appearance', read)
    return () => window.removeEventListener('rp:super-appearance', read)
  }, [])
  return a
}
