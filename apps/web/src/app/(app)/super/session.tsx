'use client'

import { createContext, useContext } from 'react'
import type { useRouter } from 'next/navigation'
import { api, setToken } from '@/lib/api'

export const SuperCtx = createContext<{ token: string; name: string } | null>(null)
export const useSuper = () => useContext(SuperCtx)!

export const subTone = (s?: string) => (s === 'active' ? 'success' : s === 'trial' ? 'warning' : 'danger') as 'success' | 'warning' | 'danger'

/** Super admin "log in as": a 2-hour support session for the restaurant's admin portal. */
export async function impersonate(token: string, id: string, router: ReturnType<typeof useRouter>) {
  const r = await api<{ token: string }>(`/identity/super/merchants/${id}/impersonate`, { method: 'POST', token })
  setToken('support', r.token)
  router.push('/admin')
}
