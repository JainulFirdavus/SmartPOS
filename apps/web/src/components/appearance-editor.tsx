'use client'

import { Check, Moon, Monitor, Sparkles, Sun, Square } from 'lucide-react'
import type { CSSProperties, ReactNode } from 'react'
import { cx } from '@/lib/format'
import { ACCENTS, type Appearance, type PortalTheme } from './theme'

/**
 * Pick a portal look: Aurora (MenuLister's glass-and-gradient style) or Classic, light / dark / auto,
 * and any accent colour. Shows a live preview using the same theme tokens as the real portal.
 */
export function AppearanceEditor({ value, onChange, portal, extra }: { value: Appearance; onChange: (a: Appearance) => void; portal: PortalTheme; extra?: ReactNode }) {
  const set = (patch: Partial<Appearance>) => onChange({ ...value, ...patch })
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_300px]">
      <div className="grid content-start gap-5">
        <div>
          <div className="mb-2 text-sm font-semibold">Style</div>
          <div className="grid grid-cols-2 gap-3">
            {([
              { v: 'aurora', title: 'Aurora', text: 'Glass cards and drifting colour light, like the Aurora QR menu', icon: <Sparkles className="size-5" /> },
              { v: 'classic', title: 'Classic', text: 'Clean solid cards, calm and simple', icon: <Square className="size-5" /> },
            ] as const).map((o) => (
              <button key={o.v} type="button" onClick={() => set({ style: o.v })} className={cx('relative rounded-2xl border-2 p-4 text-left transition', value.style === o.v ? 'border-primary bg-primary-soft' : 'border-line hover:bg-surface-2')}>
                {value.style === o.v && <Check className="absolute right-3 top-3 size-4 text-primary" />}
                <span className="text-primary">{o.icon}</span>
                <div className="mt-2 font-bold">{o.title}</div>
                <div className="text-xs text-muted">{o.text}</div>
              </button>
            ))}
          </div>
        </div>
        <div>
          <div className="mb-2 text-sm font-semibold">Mode</div>
          <div className="grid grid-cols-3 gap-2">
            {([{ v: 'light', l: 'Light', i: <Sun className="size-4" /> }, { v: 'dark', l: 'Dark', i: <Moon className="size-4" /> }, { v: 'system', l: 'Auto (device)', i: <Monitor className="size-4" /> }] as const).map((o) => (
              <button key={o.v} type="button" onClick={() => set({ mode: o.v })} className={cx('flex h-11 items-center justify-center gap-2 rounded-xl border-2 text-sm font-semibold transition', value.mode === o.v ? 'border-primary bg-primary-soft text-primary-deep' : 'border-line hover:bg-surface-2')}>{o.i}{o.l}</button>
            ))}
          </div>
        </div>
        <div>
          <div className="mb-2 text-sm font-semibold">Accent colour</div>
          <div className="flex flex-wrap items-center gap-2">
            {ACCENTS.map((c) => (
              <button key={c} type="button" aria-label={c} onClick={() => set({ accent: c })} className={cx('grid size-9 place-items-center rounded-full ring-offset-2 ring-offset-surface transition hover:scale-110', value.accent.toLowerCase() === c && 'ring-2 ring-ink')} style={{ background: c }}>
                {value.accent.toLowerCase() === c && <Check className="size-4 text-white" />}
              </button>
            ))}
            <label className="flex h-9 cursor-pointer items-center gap-2 rounded-full border border-line pl-1 pr-3 text-xs font-semibold">
              <input type="color" value={value.accent} onChange={(e) => set({ accent: e.target.value })} className="size-7 cursor-pointer rounded-full border-0 bg-transparent p-0" />
              Custom {value.accent.toUpperCase()}
            </label>
          </div>
        </div>
        {extra}
      </div>
      <Preview value={value} portal={portal} />
    </div>
  )
}

function Preview({ value, portal }: { value: Appearance; portal: PortalTheme }) {
  const mode = value.mode === 'system' ? (typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : value.mode
  return (
    <div>
      <div className="mb-2 text-sm font-semibold">Preview</div>
      <div data-theme={portal} data-style={value.style} data-mode={mode} style={{ '--primary': value.accent } as CSSProperties} className="relative isolate h-64 overflow-hidden rounded-2xl border border-line text-ink">
        {value.style === 'aurora' && <div className="rp-aurora !absolute" aria-hidden="true"><i /><i /><i /></div>}
        <div className="flex h-full">
          <div className="w-16 shrink-0 border-r border-line bg-sidebar p-2">
            <div className="mb-3 size-7 rounded-lg bg-primary" />
            {[0, 1, 2, 3].map((i) => <div key={i} className={cx('mb-1.5 h-6 rounded-lg', i === 0 ? 'bg-primary-soft' : 'bg-surface-2')} />)}
          </div>
          <div className="flex-1 p-3">
            <div className="font-display text-sm font-extrabold">Good evening</div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {['RM 2,480', '64 orders'].map((t) => <div key={t} className="rounded-xl border border-line bg-surface p-2 shadow-card"><div className="text-[9px] text-muted">TODAY</div><div className="text-sm font-extrabold">{t}</div></div>)}
            </div>
            <div className="mt-2 rounded-xl border border-line bg-surface p-2 shadow-card">
              <div className="flex h-16 items-end gap-1">{[30, 55, 40, 80, 65, 95, 50].map((h, i) => <div key={i} className="flex-1 rounded-t bg-primary" style={{ height: `${h}%`, opacity: 0.55 + i * 0.06 }} />)}</div>
            </div>
            <div className="mt-2 flex gap-2"><span className="rounded-lg bg-primary px-3 py-1 text-[10px] font-bold text-on-primary">Primary</span><span className="rounded-lg bg-primary-soft px-3 py-1 text-[10px] font-bold text-primary-deep">Soft</span></div>
          </div>
        </div>
      </div>
    </div>
  )
}
