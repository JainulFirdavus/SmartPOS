'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { KIOSK_LAYOUT_DEFAULTS, kioskLayout, type KioskLayout } from '@rp/common/features'
import { Button, Card, CardHeader, Field, Input, Segmented, Select, Toggle } from '@/components/ui'
import { ACCENTS } from '@/components/theme'

// Labels only — the fonts themselves load on the kiosk page (kiosk/fonts.ts), not in the admin.
const FONTS: Record<KioskLayout['font'], string> = { brand: 'Brand (Sora & Jakarta)', modern: 'Modern (Inter)', rounded: 'Friendly (Nunito)', elegant: 'Elegant (Playfair)', bold: 'Bold (Poppins)' }
const DEVICES = {
  portrait: { label: 'Kiosk 1080×1920', w: 1080, h: 1920 },
  landscape: { label: 'Landscape 1920×1080', w: 1920, h: 1080 },
  tablet: { label: 'Tablet 1280×800', w: 1280, h: 800 },
  ipad: { label: 'iPad 820×1180', w: 820, h: 1180 },
} as const
type Device = keyof typeof DEVICES
type Screen = 'attract' | 'menu' | 'dish' | 'review'

/** Settings → Kiosk screen: every look-and-feel option of the self-ordering kiosk, with a live preview. */
export function KioskSettingsTab({ value, onChange }: { value: Partial<KioskLayout> | undefined; onChange: (v: KioskLayout) => void }) {
  const k = kioskLayout(value)
  const set = <K extends keyof KioskLayout>(key: K, v: KioskLayout[K]) => onChange({ ...k, [key]: v })
  const setTheme = (patch: Partial<KioskLayout['theme']>) => onChange({ ...k, theme: { ...k.theme, ...patch } })

  return (
    <div className="grid gap-6 2xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="grid content-start gap-6">
        <Card>
          <CardHeader title="Theme" subtitle="Colours of the kiosk. Changes show in the preview right away; press Save changes to send them to every kiosk." action={<Button size="sm" variant="ghost" icon={<RotateCcw className="size-4" />} onClick={() => onChange(KIOSK_LAYOUT_DEFAULTS)}>Reset all</Button>} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Style"><Segmented value={k.theme.style} onChange={(v) => setTheme({ style: v })} options={[{ value: 'classic', label: 'Classic' }, { value: 'aurora', label: 'Aurora' }]} /></Field>
            <Field label="Mode"><Segmented value={k.theme.mode} onChange={(v) => setTheme({ mode: v })} options={[{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} /></Field>
            <Field label="Accent colour" className="sm:col-span-2">
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => setTheme({ accent: '' })} className={`h-10 rounded-xl border-2 px-3 text-sm font-semibold ${k.theme.accent === '' ? 'border-primary bg-primary-soft' : 'border-line'}`}>Brand colour</button>
                {ACCENTS.map((c) => <button key={c} type="button" aria-label={c} onClick={() => setTheme({ accent: c })} className={`size-10 rounded-xl border-2 ${k.theme.accent === c ? 'border-ink' : 'border-transparent'}`} style={{ background: c }} />)}
                <input type="color" aria-label="Custom colour" value={k.theme.accent || '#f97316'} onChange={(e) => setTheme({ accent: e.target.value })} className="h-10 w-14 cursor-pointer rounded-xl border border-line bg-surface p-1" />
              </div>
              <p className="mt-1 text-xs text-muted">“Brand colour” follows Menu → QR menu design.</p>
            </Field>
            <Field label="Font"><Select value={k.font} onChange={(e) => set('font', e.target.value as KioskLayout['font'])}>{Object.entries(FONTS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
            <Field label="Corners"><Segmented value={k.corners} onChange={(v) => set('corners', v)} options={[{ value: 'sharp', label: 'Sharp' }, { value: 'soft', label: 'Soft' }, { value: 'round', label: 'Round' }]} /></Field>
          </div>
        </Card>

        <Card>
          <CardHeader title="Size" subtitle="How big buttons, text and pictures are." />
          <div className="grid gap-4">
            <Toggle checked={k.autoFit} onChange={(v) => set('autoFit', v)} label="Fit to the screen automatically" description="Recommended. A large kiosk and a small tablet both get a comfortable size." />
            <Field label={`${k.autoFit ? 'Adjust' : 'Size'} · ${k.scale}%`}>
              <div className="flex items-center gap-3">
                <input type="range" min={70} max={140} step={5} value={k.scale} onChange={(e) => set('scale', Number(e.target.value))} className="flex-1 accent-[var(--primary)]" />
                <Input type="number" min={70} max={140} step={5} value={k.scale} onChange={(e) => set('scale', Math.min(140, Math.max(70, Number(e.target.value) || 100)))} className="!w-24" />
              </div>
            </Field>
          </div>
        </Card>

        <Card>
          <CardHeader title="Menu grid" subtitle="How dishes are laid out." />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Columns" className="sm:col-span-2"><Segmented value={k.columns} onChange={(v) => set('columns', v)} options={[{ value: 'auto', label: 'Auto' }, ...(['2', '3', '4', '5', '6'] as const).map((n) => ({ value: n, label: n }))]} /></Field>
            {k.columns === 'auto' && <Field label="Card size" hint="Auto fits as many cards as the screen allows"><Segmented value={k.cardSize} onChange={(v) => set('cardSize', v)} options={[{ value: 'sm', label: 'Small' }, { value: 'md', label: 'Medium' }, { value: 'lg', label: 'Large' }]} /></Field>}
            <Field label="Dish photo"><Segmented value={k.cardImage} onChange={(v) => set('cardImage', v)} options={[{ value: 'wide', label: 'Wide' }, { value: 'square', label: 'Square' }, { value: 'none', label: 'No photo' }]} /></Field>
            <div className="flex items-end sm:col-span-2"><Toggle checked={k.cardDescription} onChange={(v) => set('cardDescription', v)} label="Show the description on each card" /></div>
          </div>
        </Card>

        <Card>
          <CardHeader title="Categories, popup & offers" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Category bar"><Segmented value={k.categoryNav} onChange={(v) => set('categoryNav', v)} options={[{ value: 'side', label: 'Left side' }, { value: 'top', label: 'Top' }]} /></Field>
            <div className="flex items-end"><Toggle checked={k.categoryImages} onChange={(v) => set('categoryImages', v)} label="Category pictures" /></div>
            <Field label="Dish popup"><Segmented value={k.popup} onChange={(v) => set('popup', v)} options={[{ value: 'center', label: 'Centre' }, { value: 'sheet', label: 'Bottom sheet' }, { value: 'full', label: 'Full screen' }]} /></Field>
            <div className="flex items-end"><Toggle checked={k.popupImage} onChange={(v) => set('popupImage', v)} label="Photo in the popup" /></div>
            <Toggle checked={k.attractOffers} onChange={(v) => set('attractOffers', v)} label="Offers on the welcome screen" />
            <Toggle checked={k.menuOffers} onChange={(v) => set('menuOffers', v)} label="Offers above the menu" />
          </div>
        </Card>
      </div>

      <KioskPreview layout={k} />
    </div>
  )
}

/** The real kiosk page in a frame at a real screen size, scaled down to fit; unsaved changes are sent to it live. */
function KioskPreview({ layout }: { layout: KioskLayout }) {
  const [device, setDevice] = useState<Device>('portrait')
  const [screen, setScreen] = useState<Screen>('menu')
  const box = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLIFrameElement>(null)
  const [width, setWidth] = useState(600)
  const d = DEVICES[device]
  const maxH = 760
  const zoom = Math.min(width / d.w, maxH / d.h)

  useEffect(() => {
    if (!box.current) return
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width))
    ro.observe(box.current)
    return () => ro.disconnect()
  }, [])
  const send = useCallback((msg: object) => frame.current?.contentWindow?.postMessage(msg, window.location.origin), [])
  // Push the draft whenever it changes, and again whenever the kiosk (re)loads and says it is ready.
  const json = JSON.stringify(layout)
  useEffect(() => { send({ type: 'rp:kiosk-layout', layout }) }, [json, send]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== frame.current?.contentWindow || e.data?.type !== 'rp:kiosk-ready') return
      send({ type: 'rp:kiosk-layout', layout })
      send({ type: 'rp:kiosk-show', screen })
    }
    window.addEventListener('message', onMsg)
    return () => window.removeEventListener('message', onMsg)
  }, [json, screen, send]) // eslint-disable-line react-hooks/exhaustive-deps
  const show = (s: Screen) => { setScreen(s); send({ type: 'rp:kiosk-show', screen: s }) }

  return (
    <Card className="2xl:sticky 2xl:top-6 2xl:h-fit">
      <CardHeader title="Live preview" subtitle="The real kiosk with your menu. Orders placed here are not sent." />
      <div className="mb-3 flex flex-wrap gap-2">
        <Segmented size="sm" value={screen} onChange={show} options={[{ value: 'attract', label: 'Welcome' }, { value: 'menu', label: 'Menu' }, { value: 'dish', label: 'Dish popup' }, { value: 'review', label: 'Your order' }]} />
        <Select className="!h-9 w-auto text-sm" value={device} onChange={(e) => setDevice(e.target.value as Device)}>{Object.entries(DEVICES).map(([v, x]) => <option key={v} value={v}>{x.label}</option>)}</Select>
      </div>
      <div ref={box} className="w-full">
        <div className="mx-auto overflow-hidden rounded-2xl border-[6px] border-stone-900 bg-stone-900 shadow-xl" style={{ width: d.w * zoom + 12, height: d.h * zoom + 12 }}>
          <iframe key={device} ref={frame} src="/kiosk?preview" title="Kiosk preview" style={{ width: d.w, height: d.h, transform: `scale(${zoom})`, transformOrigin: '0 0' }} className="block border-0 bg-white" />
        </div>
      </div>
      <p className="mt-2 text-center text-xs text-muted">{d.label} shown at {Math.round(zoom * 100)}%</p>
    </Card>
  )
}
