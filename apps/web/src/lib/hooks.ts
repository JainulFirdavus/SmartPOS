'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { api, ApiError, getToken, type SessionKind } from './api'

/** Reads a stored session token and follows changes (sign in / out in another component or tab). */
export function useToken(kind: SessionKind) {
  const [token, setTok] = useState<string | null | undefined>(undefined)
  useEffect(() => {
    const read = () => setTok(getToken(kind))
    read()
    window.addEventListener('rp:session', read)
    window.addEventListener('storage', read)
    return () => {
      window.removeEventListener('rp:session', read)
      window.removeEventListener('storage', read)
    }
  }, [kind])
  return token
}

/** GET a resource; `reload()` refetches. Skips while `token` is undefined (still loading) or when path is null. */
export function useData<T = any>(path: string | null, token: string | null | undefined, opts: { interval?: number } = {}) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<ApiError | null>(null)
  const [loading, setLoading] = useState(true)
  const current = useRef(path)
  current.current = path
  const load = useCallback(async () => {
    if (!path || token === undefined) return
    try {
      const d = await api<T>(path, { token })
      if (current.current === path) {
        setData(d)
        setError(null)
      }
    } catch (e) {
      if (current.current === path) setError(e as ApiError)
    } finally {
      if (current.current === path) setLoading(false)
    }
  }, [path, token])
  useEffect(() => {
    setLoading(true)
    void load()
  }, [load])
  useEffect(() => {
    if (!opts.interval) return
    const t = setInterval(() => void load(), opts.interval)
    return () => clearInterval(t)
  }, [load, opts.interval])
  return { data, error, loading, reload: load, setData }
}

/** Wraps an async action with busy state and toast-friendly error capture. */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const run = useCallback(async <T,>(fn: () => Promise<T>, onError?: (e: Error) => void): Promise<T | undefined> => {
    setBusy(true)
    try {
      return await fn()
    } catch (e) {
      onError?.(e as Error)
      return undefined
    } finally {
      setBusy(false)
    }
  }, [])
  return { busy, run }
}

/** Short beep for new orders (no audio file needed). */
export function beep(times = 2) {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    const ctx = new Ctx()
    for (let i = 0; i < times; i++) {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.type = 'sine'
      o.frequency.value = i % 2 ? 1320 : 880
      g.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.22)
      g.gain.exponentialRampToValueAtTime(0.4, ctx.currentTime + i * 0.22 + 0.02)
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.22 + 0.18)
      o.connect(g).connect(ctx.destination)
      o.start(ctx.currentTime + i * 0.22)
      o.stop(ctx.currentTime + i * 0.22 + 0.2)
    }
    setTimeout(() => void ctx.close(), times * 250 + 300)
  } catch { /* audio blocked until the user taps the screen */ }
}
