'use client'

import { useEffect } from 'react'
import type { CSSProperties, ReactNode } from 'react'

export type PortalTheme = 'brand' | 'admin' | 'super' | 'pos' | 'kiosk' | 'kds'

/**
 * Applies a portal theme to <html> (so modals and toasts rendered into <body> match) and to the wrapper for first paint.
 * `accent` overrides the primary colour (kiosk uses the restaurant's brand colour).
 */
export function ThemeRoot({ theme, preset, accent, children, className }: { theme: PortalTheme; preset?: string; accent?: string; children: ReactNode; className?: string }) {
  useEffect(() => {
    const html = document.documentElement
    html.dataset.theme = theme
    if (preset) html.dataset.preset = preset
    else delete html.dataset.preset
    if (accent) html.style.setProperty('--primary', accent)
    else html.style.removeProperty('--primary')
    return () => {
      delete html.dataset.preset
      html.style.removeProperty('--primary')
    }
  }, [theme, preset, accent])
  const style = accent ? ({ '--primary': accent } as CSSProperties) : undefined
  return <div data-theme={theme} data-preset={preset} style={style} className={className ?? 'min-h-dvh'}>{children}</div>
}
