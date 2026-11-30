'use client'

import { createContext, useContext, useEffect, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'

export type PortalTheme = 'brand' | 'admin' | 'super' | 'pos' | 'kiosk' | 'kds'
export type ThemeStyle = 'aurora' | 'classic'
export type ThemeMode = 'light' | 'dark' | 'system'
export type Appearance = { style: ThemeStyle; mode: ThemeMode; accent: string }

export const ACCENTS = ['#f97316', '#ef4444', '#ec4899', '#a855f7', '#6366f1', '#0ea5e9', '#14b8a6', '#22c55e', '#eab308', '#d66b42']
export const DEFAULT_APPEARANCE: Record<'admin' | 'super' | 'pos', Appearance> = {
  admin: { style: 'aurora', mode: 'light', accent: '#f97316' },
  super: { style: 'aurora', mode: 'dark', accent: '#f97316' },
  pos: { style: 'classic', mode: 'dark', accent: '#f97316' },
}

/** Per-browser light/dark choice that overrides the restaurant default (the sun/moon switch in the sidebar). */
const modeKey = (portal: string) => `rp.mode.${portal}`
export function getModeOverride(portal: string): ThemeMode | null {
  try { return (localStorage.getItem(modeKey(portal)) as ThemeMode) || null } catch { return null }
}
export function setModeOverride(portal: string, mode: ThemeMode | null) {
  try { if (mode) localStorage.setItem(modeKey(portal), mode); else localStorage.removeItem(modeKey(portal)) } catch { /* ignore */ }
  window.dispatchEvent(new Event('rp:mode'))
}

function useSystemDark() {
  const [dark, setDark] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    setDark(mq.matches)
    const on = (e: MediaQueryListEvent) => setDark(e.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return dark
}

function useModeOverride(portal: string) {
  const [mode, setMode] = useState<ThemeMode | null>(null)
  useEffect(() => {
    const read = () => setMode(getModeOverride(portal))
    read()
    window.addEventListener('rp:mode', read)
    window.addEventListener('storage', read)
    return () => { window.removeEventListener('rp:mode', read); window.removeEventListener('storage', read) }
  }, [portal])
  return mode
}

const ResolvedCtx = createContext<{ mode: 'light' | 'dark'; style: ThemeStyle | null; chosen: ThemeMode | null; portal: string }>({ mode: 'light', style: null, chosen: null, portal: '' })
export const useResolvedTheme = () => useContext(ResolvedCtx)

/**
 * Applies a portal theme to <html> (so modals and toasts rendered into <body> match) and to the wrapper for first paint.
 * - `accent` alone overrides the primary colour (kiosk uses the restaurant's brand colour).
 * - `appearance` turns on the Aurora / Classic × light / dark × accent system (admin, super admin, Aurora POS).
 */
export function ThemeRoot({ theme, preset, accent, appearance, children, className }: { theme: PortalTheme; preset?: string; accent?: string; appearance?: Appearance; children: ReactNode; className?: string }) {
  const systemDark = useSystemDark()
  const override = useModeOverride(theme)
  const chosen = appearance ? (override ?? appearance.mode) : null
  const mode: 'light' | 'dark' = chosen === 'system' ? (systemDark ? 'dark' : 'light') : (chosen ?? 'light')
  const style = appearance?.style ?? null
  const primary = appearance?.accent ?? accent

  useEffect(() => {
    const html = document.documentElement
    html.dataset.theme = theme
    if (preset) html.dataset.preset = preset
    else delete html.dataset.preset
    if (style) { html.dataset.style = style; html.dataset.mode = mode } else { delete html.dataset.style; delete html.dataset.mode }
    if (primary) html.style.setProperty('--primary', primary)
    else html.style.removeProperty('--primary')
    return () => {
      delete html.dataset.preset
      delete html.dataset.style
      delete html.dataset.mode
      html.style.removeProperty('--primary')
    }
  }, [theme, preset, style, mode, primary])

  const css = primary ? ({ '--primary': primary } as CSSProperties) : undefined
  return (
    <ResolvedCtx.Provider value={{ mode, style, chosen, portal: theme }}>
      <div data-theme={theme} data-preset={preset} data-style={style ?? undefined} data-mode={style ? mode : undefined} style={css} className={`${className ?? 'min-h-dvh'} relative isolate`}>
        {style === 'aurora' && <div className="rp-aurora" aria-hidden="true"><i /><i /><i /></div>}
        {children}
      </div>
    </ResolvedCtx.Provider>
  )
}

/** Sun / moon / auto switch. Saved in this browser only; the restaurant default is set in Settings → Appearance. */
export function ModeSwitch({ compact }: { compact?: boolean }) {
  const { chosen, portal, style } = useResolvedTheme()
  if (!style) return null
  const opts: { v: ThemeMode; label: string; icon: string }[] = [{ v: 'light', label: 'Light', icon: '☀︎' }, { v: 'dark', label: 'Dark', icon: '☾' }, { v: 'system', label: 'Auto', icon: '◐' }]
  return (
    <div className="flex rounded-xl bg-surface-2 p-1" role="radiogroup" aria-label="Light or dark mode">
      {opts.map((o) => (
        <button key={o.v} type="button" role="radio" aria-checked={chosen === o.v} title={o.label} onClick={() => setModeOverride(portal, o.v)}
          className={`flex-1 rounded-lg px-2 py-1.5 text-xs font-bold transition ${chosen === o.v ? 'bg-surface text-ink shadow-card' : 'text-muted hover:text-ink'}`}>
          <span aria-hidden="true">{o.icon}</span>{!compact && <span className="ml-1">{o.label}</span>}
        </button>
      ))}
    </div>
  )
}
