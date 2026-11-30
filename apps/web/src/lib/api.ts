'use client'

/**
 * Browser API client. Every call goes to /api/<service>/... on this site (Next forwards it to the gateway).
 *
 * Sessions kept in this browser:
 *   user   - owner / manager / super admin signed in with email + password (admin portals)
 *   device - a paired POS, kiosk, KDS or display screen (long-lived)
 *   staff  - a staff member signed in with a PIN on a paired device (short-lived)
 *   support- a super admin's "log in as" token for a restaurant (kept apart from their own session)
 */
export type SessionKind = 'user' | 'device' | 'staff' | 'support'
const KEY = (k: SessionKind) => `rp.session.${k}`

export function getToken(kind: SessionKind): string | null {
  try {
    const t = localStorage.getItem(KEY(kind))
    if (!t) return null
    const payload = JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))
    if (payload.exp && payload.exp * 1000 < Date.now()) {
      localStorage.removeItem(KEY(kind))
      return null
    }
    return t
  } catch {
    return null
  }
}

export function setToken(kind: SessionKind, token: string | null) {
  try {
    if (token) localStorage.setItem(KEY(kind), token)
    else localStorage.removeItem(KEY(kind))
  } catch { /* storage blocked */ }
  window.dispatchEvent(new Event('rp:session'))
}

export function claimsOf(token: string | null): Record<string, any> | null {
  if (!token) return null
  try {
    return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))
  } catch {
    return null
  }
}

export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string, public details?: any) {
    super(message)
  }
}

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; token?: string | null; headers?: Record<string, string> } = {}): Promise<T> {
  const isForm = typeof FormData !== 'undefined' && opts.body instanceof FormData
  const res = await fetch(`/api${path}`, {
    method: opts.method ?? (opts.body === undefined ? 'GET' : 'POST'),
    headers: {
      ...(opts.body !== undefined && !isForm && { 'content-type': 'application/json' }),
      ...(opts.token && { authorization: `Bearer ${opts.token}` }),
      ...opts.headers,
    },
    body: opts.body === undefined ? undefined : isForm ? (opts.body as FormData) : JSON.stringify(opts.body),
    cache: 'no-store',
  })
  const text = await res.text()
  let data: any = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = text
  }
  if (!res.ok) {
    if (res.status === 401) window.dispatchEvent(new CustomEvent('rp:unauthorized', { detail: path }))
    throw new ApiError(res.status, data?.error ?? (res.status >= 500 ? 'The server is not responding. Please try again.' : `Request failed (${res.status})`), data?.code, data?.details)
  }
  return data as T
}

/** Downloads a file response (reports) with the given token. */
export async function download(path: string, token: string | null, fallbackName: string) {
  const res = await fetch(`/api${path}`, { headers: token ? { authorization: `Bearer ${token}` } : {} })
  if (!res.ok) {
    const data = await res.json().catch(() => null)
    throw new ApiError(res.status, data?.error ?? 'Download failed', data?.code)
  }
  const blob = await res.blob()
  const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') || '')?.[1] || fallbackName
  const url = URL.createObjectURL(blob)
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function uploadImage(file: File, token: string | null) {
  const form = new FormData()
  form.append('file', file)
  return api<{ url: string }>('/catalog/uploads', { method: 'POST', body: form, token })
}
