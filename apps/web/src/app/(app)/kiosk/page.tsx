'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Check, ChefHat, Expand, Minus, NotebookPen, Plus, ShoppingBag, Trash2, UtensilsCrossed, X } from 'lucide-react'
import { round2 } from '@rp/common/money'
import { DeviceGate } from '@/components/device-gate'
import { ThemeRoot } from '@/components/theme'
import { Button, Spinner } from '@/components/ui'
import { api } from '@/lib/api'
import { useRealtime } from '@/lib/socket'
import { cx, money as fmt } from '@/lib/format'
import { kitchenTicketBytes } from '@rp/common/escpos'
import { localPrinterMode, sendBytes } from '@/lib/printing'
import type { ModGroup, MenuItem } from '../pos/parts'
import { kioskLayout, type KioskLayout } from '@rp/common/features'
import { KIOSK_FONTS, kioskFontVars } from './fonts'

type Menu = { restaurant: { name: string; logoUrl: string | null; accentColor: string; kioskHeadline: string; kioskImageUrl: string | null; coverImageUrl: string | null; currency: string }; categories: { id: string; name: string; emoji: string; imageUrl: string | null; items: (MenuItem & { description: string | null })[] }[]; modifierGroups: ModGroup[]; promotions: Promo[] }
type Promo = { id: string; title: string; description: string | null; discountLabel: string; promoCode: string | null; imageUrl: string | null; emoji: string; color: string }
type Line = { key: string; itemId: string; name: string; unit: number; qty: number; modifierIds: string[]; modifierNames: string[]; note: string; emoji: string; imageUrl: string | null }
type KioskDish = Menu['categories'][number]['items'][number] & { isSpicy?: boolean; isVegetarian?: boolean; isChefSpecial?: boolean }
const DEFAULT_QUICK_NOTES = ['Less spicy', 'Extra spicy', 'No onion', 'No garlic', 'Less oil', 'Less sugar', 'No ice', 'Sauce on the side']
/** Same dish + same options + same instructions = one cart line. */
const lineKey = (l: Pick<Line, 'itemId' | 'modifierIds' | 'note'>) => `${l.itemId}|${[...l.modifierIds].sort().join(',')}|${l.note.trim().toLowerCase()}`
type Step = 'attract' | 'menu' | 'review' | 'done'
const IDLE_MS = 90_000
const CARD_MIN = { sm: 11, md: 14, lg: 18 } as const
const RADIUS = { sharp: ['0.375rem', '0.625rem'], soft: ['1rem', '1.25rem'], round: ['1.75rem', '2.5rem'] } as const

/**
 * Scales the whole kiosk (everything is sized in rem) by setting <html>'s font size.
 * Auto-fit sizes it to the screen: a 1080p kiosk gets ~100%, a 10" tablet ~80%, a phone ~60%.
 */
function useKioskScale(layout: KioskLayout) {
  useEffect(() => {
    const html = document.documentElement
    const apply = () => {
      const fit = layout.autoFit ? Math.min(1.25, Math.max(0.6, Math.min(window.innerWidth, window.innerHeight) / 1000)) : 1
      html.style.fontSize = `${(16 * fit * layout.scale) / 100}px`
    }
    apply()
    window.addEventListener('resize', apply)
    return () => { window.removeEventListener('resize', apply); html.style.removeProperty('font-size') }
  }, [layout.autoFit, layout.scale])
}

/** Self-ordering kiosk: attract screen → eat here / take away → menu → options → review → queue number. */
export default function KioskPage() {
  return <DeviceGate types={['KIOSK']} theme="kiosk" label="Self-ordering kiosk">{(token) => <Kiosk token={token} />}</DeviceGate>
}

function Kiosk({ token }: { token: string }) {
  const [menu, setMenu] = useState<Menu | null>(null)
  const [settings, setSettings] = useState<Record<string, any> | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [step, setStep] = useState<Step>('attract')
  const [type, setType] = useState<'dine_in' | 'takeaway'>('takeaway')
  const [cat, setCat] = useState<string | null>(null)
  const [lines, setLines] = useState<Line[]>([])
  const [item, setItem] = useState<KioskDish | null>(null)
  const [name, setName] = useState('')
  const [orderNote, setOrderNote] = useState('')
  const [editNote, setEditNote] = useState<Line | null>(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<{ number: string; status: string; total: number } | null>(null)
  const [slide, setSlide] = useState(0)
  const [offer, setOffer] = useState<Promo | null>(null)
  const idle = useRef<number | null>(null)
  // Admin → Settings → Kiosk screen shows this page in a preview frame (?preview) and sends unsaved changes.
  const [preview, setPreview] = useState(false)
  const [draft, setDraft] = useState<Partial<KioskLayout> | null>(null)
  const layout = kioskLayout(draft ?? settings?.kioskLayout)
  useKioskScale(layout)

  const load = useCallback(async () => {
    try {
      const [m, s] = await Promise.all([api<Menu>('/catalog/menu?channel=KIOSK', { token }), api('/orders/settings', { token })])
      setMenu(m)
      setSettings(s)
      setCat((c) => c ?? m.categories[0]?.id ?? null)
    } catch (e) {
      setError((e as Error).message)
    }
  }, [token])
  useEffect(() => { void load() }, [load])
  useRealtime(token, (e) => { if (e.type === 'menu.changed' || e.type === 'settings.changed') void load() })
  useEffect(() => { setPreview(new URLSearchParams(window.location.search).has('preview')) }, [])
  useEffect(() => {
    if (!preview) return
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || !e.data || typeof e.data !== 'object') return
      if (e.data.type === 'rp:kiosk-layout') setDraft(e.data.layout)
      if (e.data.type === 'rp:kiosk-show' && menu) {
        const first = menu.categories.flatMap((c) => c.items).find((i) => i.isAvailable)
        setItem(null); setEditNote(null); setOffer(null)
        if (e.data.screen === 'attract') setStep('attract')
        if (e.data.screen === 'menu' || e.data.screen === 'dish') setStep('menu')
        if (e.data.screen === 'dish' && first) setItem(first)
        if (e.data.screen === 'review') {
          if (first) setLines((x) => (x.length ? x : [{ key: `${first.id}||`, itemId: first.id, name: first.name, unit: Number(first.price), qty: 2, modifierIds: [], modifierNames: [], note: 'Less spicy', emoji: first.emoji, imageUrl: first.imageUrl }]))
          setStep('review')
        }
      }
    }
    window.addEventListener('message', onMsg)
    window.parent?.postMessage({ type: 'rp:kiosk-ready' }, window.location.origin)
    return () => window.removeEventListener('message', onMsg)
  }, [preview, menu])

  const reset = useCallback(() => {
    setStep('attract')
    setLines([])
    setName('')
    setOrderNote('')
    setEditNote(null)
    setItem(null)
    setDone(null)
    setCat(menu?.categories[0]?.id ?? null)
  }, [menu])
  const poke = useCallback(() => {
    if (idle.current) clearTimeout(idle.current)
    idle.current = window.setTimeout(reset, step === 'done' ? 20_000 : IDLE_MS)
  }, [reset, step])
  useEffect(() => {
    if (step === 'attract') return
    poke()
    window.addEventListener('pointerdown', poke)
    return () => { window.removeEventListener('pointerdown', poke); if (idle.current) clearTimeout(idle.current) }
  }, [step, poke])

  const money = (n: number) => fmt(n, menu?.restaurant.currency ?? 'MYR')
  const total = round2(lines.reduce((s, l) => s + l.unit * l.qty, 0))
  const count = lines.reduce((s, l) => s + l.qty, 0)
  const current = menu?.categories.find((c) => c.id === cat)
  const promos: Promo[] = menu?.promotions ?? []
  useEffect(() => {
    if (promos.length < 2 || step !== 'attract') return
    const t = setInterval(() => setSlide((n) => (n + 1) % promos.length), 5000)
    return () => clearInterval(t)
  }, [promos.length, step])

  const quickNotes: string[] = settings?.kioskQuickNotes ?? DEFAULT_QUICK_NOTES
  const add = (l: Omit<Line, 'key'>) => {
    const key = lineKey(l)
    setLines((x) => (x.some((y) => y.key === key) ? x.map((y) => (y.key === key ? { ...y, qty: y.qty + l.qty } : y)) : [...x, { ...l, key }]))
    setItem(null)
  }
  /** Changes a cart line's instructions; merges it into an identical line if one exists. */
  const setLineNote = (line: Line, note: string) => {
    setLines((x) => {
      const key = lineKey({ ...line, note })
      const rest = x.filter((y) => y.key !== line.key)
      const same = rest.find((y) => y.key === key)
      if (same) return rest.map((y) => (y.key === key ? { ...y, qty: y.qty + line.qty } : y))
      return x.map((y) => (y.key === line.key ? { ...y, note, key } : y))
    })
    setEditNote(null)
  }

  async function place() {
    if (preview) { setError('Preview only — orders from the admin preview are not sent to the kitchen.'); setTimeout(() => setError(null), 4000); return }
    setBusy(true)
    try {
      const r = await api<{ number: string; status: string; total: number; trackingToken: string }>('/orders/kiosk/orders', { body: { type, customerName: name.trim() || undefined, note: orderNote.trim() || undefined, lines: lines.map((l) => ({ itemId: l.itemId, qty: l.qty, modifierIds: l.modifierIds, note: l.note.trim() || undefined })) }, token })
      setDone({ number: r.number, status: r.status, total })
      setStep('done')
      // Print the queue slip on a Bluetooth/USB printer if this kiosk has one.
      const mode = localPrinterMode('browser')
      if ((mode === 'bluetooth' || mode === 'usb') && settings) {
        const slip = kitchenTicketBytes({ number: r.number, channel: 'KIOSK', orderType: type, createdAt: new Date(), customerName: name || null, note: orderNote.trim() || null, items: lines.map((l) => ({ name: l.name, qty: l.qty, modifiers: l.modifierNames, note: l.note.trim() || null })) }, settings.printer.width)
        void sendBytes(mode, slip).catch(() => {})
      }
    } catch (e) {
      setError((e as Error).message)
      setTimeout(() => setError(null), 5000)
    } finally {
      setBusy(false)
    }
  }

  if (!menu || !settings) return <ThemeRoot theme="kiosk">{error ? <div className="grid min-h-dvh place-items-center p-8 text-center text-lg">{error}</div> : <Spinner className="min-h-dvh" />}</ThemeRoot>
  const r = menu.restaurant

  return (
    <ThemeRoot theme="kiosk" appearance={{ style: layout.theme.style, mode: layout.theme.mode, accent: layout.theme.accent || r.accentColor }} className="no-select h-dvh overflow-hidden">
     <div className={cx(kioskFontVars, 'h-full')} style={{
       '--k-r': RADIUS[layout.corners][0], '--k-r2': RADIUS[layout.corners][1],
       ...(KIOSK_FONTS[layout.font].ui && { '--font-ui': KIOSK_FONTS[layout.font].ui }),
       ...(KIOSK_FONTS[layout.font].heading && { '--font-heading': KIOSK_FONTS[layout.font].heading }),
       fontFamily: 'var(--font-ui), ui-sans-serif, system-ui, sans-serif',
     } as React.CSSProperties}>
      {step === 'attract' && (
        <div role="button" tabIndex={0} className="relative flex h-full w-full cursor-pointer flex-col items-center justify-end overflow-y-auto text-white [@media(max-height:820px)]:justify-center" onClick={() => setStep('menu')} onKeyDown={(e) => e.key === 'Enter' && setStep('menu')}>
          <div className="absolute inset-0 bg-gradient-to-br from-primary to-primary-deep" />
          {(r.kioskImageUrl || r.coverImageUrl) && <img src={r.kioskImageUrl || r.coverImageUrl!} alt="" className="absolute inset-0 size-full object-cover opacity-70" />}
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
          <div className="relative w-full max-w-3xl p-10 pb-16 text-center [@media(max-height:820px)]:py-6">
            {r.logoUrl ? <img src={r.logoUrl} alt="" className="mx-auto mb-6 size-28 rounded-[var(--k-r2)] bg-white object-cover shadow-2xl [@media(max-height:820px)]:hidden" /> : <div className="mx-auto mb-6 grid size-28 place-items-center rounded-[var(--k-r2)] bg-white/20 font-display text-5xl font-extrabold backdrop-blur [@media(max-height:820px)]:hidden">{r.name.charAt(0)}</div>}
            <h1 className="font-display text-6xl font-extrabold leading-tight sm:text-7xl [@media(max-height:820px)]:text-5xl">{r.kioskHeadline || 'Order here'}</h1>
            <p className="mt-3 text-2xl text-white/85">{r.name}</p>
            {layout.attractOffers && promos.length > 0 && (() => {
              const p = promos[slide % promos.length]
              return (
                <div key={p.id} className="animate-pop mx-auto mt-8 flex max-w-2xl items-center gap-5 rounded-[var(--k-r2)] border border-white/25 bg-white/15 p-5 text-left backdrop-blur-xl">
                  {p.imageUrl ? <img src={p.imageUrl} alt="" className="size-24 shrink-0 rounded-3xl object-cover" /> : <span className="grid size-24 shrink-0 place-items-center rounded-3xl bg-white/20 text-5xl">{p.emoji}</span>}
                  <div className="min-w-0">
                    <div className="text-sm font-bold uppercase tracking-[.2em] text-white/75">Today’s offer</div>
                    <div className="font-display text-4xl font-extrabold leading-tight">{p.discountLabel || p.title}</div>
                    <div className="text-xl font-semibold">{p.discountLabel ? p.title : ''}</div>
                    {p.description && <div className="mt-1 line-clamp-2 text-white/80">{p.description}</div>}
                  </div>
                  {promos.length > 1 && <div className="ml-auto flex shrink-0 flex-col gap-1.5">{promos.map((x, i) => <span key={x.id} className={`size-2 rounded-full ${i === slide % promos.length ? 'bg-white' : 'bg-white/40'}`} />)}</div>}
                </div>
              )
            })()}
            <div className="mt-12 grid gap-4 sm:grid-cols-2 [@media(max-height:820px)]:mt-6" onClick={(e) => e.stopPropagation()}>
              {settings.kioskDineIn && <KioskChoice icon={<UtensilsCrossed className="size-12" />} label="Eat here" onClick={() => { setType('dine_in'); setStep('menu') }} />}
              <KioskChoice icon={<ShoppingBag className="size-12" />} label="Take away" onClick={() => { setType('takeaway'); setStep('menu') }} className={settings.kioskDineIn ? '' : 'sm:col-span-2'} />
            </div>
            <p className="mt-8 animate-pulse text-lg text-white/70">Tap to start</p>
          </div>
          <button className="absolute right-4 top-4 grid size-12 place-items-center rounded-2xl bg-black/30" aria-label="Full screen" onClick={(e) => { e.stopPropagation(); void document.documentElement.requestFullscreen?.() }}><Expand className="size-6" /></button>
        </div>
      )}

      {step === 'menu' && (
        <div className="flex h-full flex-col">
          <header className="flex h-20 shrink-0 items-center gap-4 border-b border-line bg-surface px-6">
            <button className="grid size-12 place-items-center rounded-2xl bg-surface-2" onClick={reset} aria-label="Start over"><X className="size-6" /></button>
            <div className="font-display text-2xl font-extrabold">{r.name}</div>
            <span className="ml-auto rounded-full bg-primary-soft px-4 py-2 font-bold text-primary-deep">{type === 'dine_in' ? '🍽 Eat here' : '🛍 Take away'}</span>
          </header>
          <div className={cx('flex min-h-0 flex-1', layout.categoryNav === 'top' && 'flex-col')}>
            {layout.categoryNav === 'top' ? (
              <nav className="flex shrink-0 gap-2 overflow-x-auto border-b border-line bg-surface px-4 py-3 scrollbar-none">
                {menu.categories.map((c) => (
                  <button key={c.id} onClick={() => setCat(c.id)} className={cx('flex shrink-0 items-center gap-2 rounded-[var(--k-r)] px-5 py-3 font-bold transition', cat === c.id ? 'bg-primary text-on-primary shadow-lg' : 'bg-surface-2 hover:bg-primary-soft')}>
                    {layout.categoryImages && (c.imageUrl ? <img src={c.imageUrl} alt="" className="size-9 rounded-lg object-cover" /> : <span className="text-2xl">{c.emoji}</span>)}
                    <span className="whitespace-nowrap text-base">{c.name}</span>
                  </button>
                ))}
              </nav>
            ) : (
              <nav className="w-36 shrink-0 overflow-y-auto border-r border-line bg-surface p-3 scrollbar-none sm:w-48">
                {menu.categories.map((c) => (
                  <button key={c.id} onClick={() => setCat(c.id)} className={cx('mb-2 flex w-full flex-col items-center gap-2 rounded-[var(--k-r)] p-3 text-center font-bold transition', cat === c.id ? 'bg-primary text-on-primary shadow-lg' : 'hover:bg-surface-2')}>
                    {layout.categoryImages && (c.imageUrl ? <img src={c.imageUrl} alt="" className="size-14 rounded-2xl object-cover" /> : <span className="text-4xl">{c.emoji}</span>)}
                    <span className="text-sm leading-tight">{c.name}</span>
                  </button>
                ))}
              </nav>
            )}
            <main className="min-w-0 flex-1 overflow-y-auto p-6 pb-36 scroll-thin">
              {layout.menuOffers && promos.length > 0 && (
                <section className="mb-7">
                  <h2 className="mb-3 font-display text-2xl font-extrabold">✨ Today’s offers</h2>
                  <div className="flex gap-4 overflow-x-auto pb-2 scrollbar-none">
                    {promos.map((p) => (
                      <button key={p.id} onClick={() => setOffer(p)} className="relative flex min-h-36 w-80 shrink-0 flex-col justify-end overflow-hidden rounded-[var(--k-r)] p-5 text-left text-white shadow-card transition active:scale-[.98]" style={{ background: p.imageUrl ? `linear-gradient(180deg, #0000 20%, #000b), url(${p.imageUrl}) center/cover` : `linear-gradient(135deg, ${p.color || 'var(--primary)'}, color-mix(in srgb, ${p.color || 'var(--primary)'} 55%, #000))` }}>
                        {!p.imageUrl && <span className="absolute right-4 top-3 text-5xl">{p.emoji}</span>}
                        <span className="font-display text-3xl font-extrabold leading-none">{p.discountLabel || p.title}</span>
                        <span className="mt-1 text-lg font-bold">{p.discountLabel ? p.title : ''}</span>
                        {p.promoCode && <span className="mt-2 w-fit rounded-full bg-white/25 px-3 py-1 text-xs font-bold tracking-widest">CODE {p.promoCode}</span>}
                      </button>
                    ))}
                  </div>
                </section>
              )}
              <h2 className="mb-5 font-display text-3xl font-extrabold">{current?.emoji} {current?.name}</h2>
              <div className="grid gap-4" style={{ gridTemplateColumns: layout.columns === 'auto' ? `repeat(auto-fill, minmax(min(100%, ${CARD_MIN[layout.cardSize]}rem), 1fr))` : `repeat(${layout.columns}, minmax(0, 1fr))` }}>
                {current?.items.map((i) => (
                  <button key={i.id} disabled={!i.isAvailable} onClick={() => setItem(i)} className={cx('relative flex overflow-hidden rounded-[var(--k-r)] border border-line bg-surface text-left shadow-card transition active:scale-[.97] disabled:opacity-40', layout.cardImage === 'none' ? 'flex-row items-center' : 'flex-col')}>
                    {layout.cardImage !== 'none' && (i.imageUrl ? <img src={i.imageUrl} alt="" className={cx('w-full object-cover', layout.cardImage === 'square' ? 'aspect-square' : 'aspect-[4/3]')} /> : <div className={cx('grid w-full place-items-center bg-surface-2 text-6xl', layout.cardImage === 'square' ? 'aspect-square' : 'aspect-[4/3]')}>{i.emoji}</div>)}
                    {layout.cardImage === 'none' && <span className="grid size-16 shrink-0 place-items-center pl-3 text-4xl">{i.emoji}</span>}
                    <div className="flex min-w-0 flex-1 flex-col p-4">
                      <span className="text-lg font-bold leading-tight">{i.name}</span>
                      {layout.cardDescription && i.description && <span className="mt-1 line-clamp-2 text-sm text-muted">{i.description}</span>}
                      <span className="mt-auto pt-2 font-display text-xl font-extrabold text-primary">{money(i.discountPercent ? round2(i.price * (100 - i.discountPercent) / 100) : i.price)}</span>
                    </div>
                    {!i.isAvailable && <span className="absolute inset-x-0 top-1/3 text-center text-xl font-extrabold uppercase text-danger">Sold out</span>}
                    <DishBadges item={i as KioskDish} />
                  </button>
                ))}
              </div>
            </main>
          </div>
          {count > 0 && (
            <div className="fixed inset-x-0 bottom-0 border-t border-line bg-surface/95 p-5 backdrop-blur">
              <button onClick={() => setStep('review')} className="mx-auto flex h-20 w-full max-w-3xl items-center gap-4 rounded-[var(--k-r)] bg-primary px-6 text-on-primary shadow-2xl transition active:scale-[.99]">
                <span className="grid size-12 place-items-center rounded-2xl bg-white/20 text-xl font-extrabold">{count}</span>
                <span className="text-2xl font-bold">Review order</span>
                <span className="ml-auto font-display text-3xl font-extrabold">{money(total)}</span>
              </button>
            </div>
          )}
        </div>
      )}

      {step === 'review' && (
        <div className="flex h-full flex-col">
          <header className="flex h-20 shrink-0 items-center gap-4 border-b border-line bg-surface px-6">
            <button className="grid size-12 place-items-center rounded-2xl bg-surface-2" onClick={() => setStep('menu')} aria-label="Back"><ArrowLeft className="size-6" /></button>
            <div className="font-display text-2xl font-extrabold">Your order</div>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto p-6">
            <div className="mx-auto grid max-w-3xl gap-3">
              {lines.map((l) => (
                <div key={l.key} className="flex items-center gap-4 rounded-[var(--k-r)] border border-line bg-surface p-4">
                  {l.imageUrl ? <img src={l.imageUrl} alt="" className="size-20 rounded-2xl object-cover" /> : <span className="grid size-20 place-items-center rounded-2xl bg-surface-2 text-4xl">{l.emoji}</span>}
                  <div className="min-w-0 flex-1">
                    <div className="text-xl font-bold">{l.name}</div>
                    {l.modifierNames.length > 0 && <div className="text-muted">{l.modifierNames.join(' · ')}</div>}
                    {l.note && <div className="mt-1 font-semibold text-warning">📝 {l.note}</div>}
                    <div className="mt-1 flex items-center gap-3"><span className="font-bold text-primary">{money(l.unit * l.qty)}</span><button className="flex items-center gap-1 rounded-xl bg-surface-2 px-3 py-1.5 text-sm font-bold" onClick={() => setEditNote(l)}><NotebookPen className="size-4" />{l.note ? 'Edit instructions' : 'Add instructions'}</button></div>
                  </div>
                  <div className="flex items-center gap-2 rounded-2xl bg-surface-2 p-1.5">
                    <button className="grid size-14 place-items-center rounded-xl bg-surface" onClick={() => setLines((x) => x.map((y) => (y.key === l.key ? { ...y, qty: y.qty - 1 } : y)).filter((y) => y.qty > 0))}>{l.qty === 1 ? <Trash2 className="size-6 text-danger" /> : <Minus className="size-6" />}</button>
                    <span className="w-10 text-center text-2xl font-extrabold">{l.qty}</span>
                    <button className="grid size-14 place-items-center rounded-xl bg-surface" onClick={() => setLines((x) => x.map((y) => (y.key === l.key ? { ...y, qty: y.qty + 1 } : y)))}><Plus className="size-6" /></button>
                  </div>
                </div>
              ))}
              <div className="mt-4 rounded-[var(--k-r)] border border-line bg-surface p-5">
                <div className="flex items-center gap-2 text-lg font-bold"><ChefHat className="size-6 text-primary" />Anything else for the kitchen?</div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {(type === 'takeaway' ? ['Cutlery please', 'No cutlery', 'Extra sauce', 'Pack drinks separately'] : ['Serve all together', 'Kids’ plates please', 'Extra plates']).map((c) => {
                    const on = orderNote.split(', ').includes(c)
                    return <button key={c} onClick={() => setOrderNote((n) => toggleChip(n, c))} className={cx('min-h-12 rounded-2xl border-2 px-4 text-base font-bold transition', on ? 'border-primary bg-primary-soft text-primary-deep' : 'border-line')}>{on && <Check className="mr-1 inline size-4" />}{c}</button>
                  })}
                </div>
                <input value={orderNote} maxLength={300} onChange={(e) => setOrderNote(e.target.value)} placeholder="Type a note for the whole order (optional)" className="mt-3 h-14 w-full rounded-2xl border-2 border-line bg-surface px-4 text-lg outline-none focus:border-primary" />
                <p className="mt-2 text-sm text-muted">Allergies? Please also tell our staff at the counter.</p>
              </div>
              <label className="mt-4 grid gap-2"><span className="text-lg font-bold">Your name (so we can call you)</span><input value={name} maxLength={30} onChange={(e) => setName(e.target.value)} className="h-16 rounded-2xl border-2 border-line bg-surface px-5 text-2xl outline-none focus:border-primary" /></label>
              {error && <div className="rounded-2xl bg-danger-soft p-4 text-lg font-bold text-danger">{error}</div>}
            </div>
          </div>
          <div className="border-t border-line bg-surface p-5">
            <div className="mx-auto flex max-w-3xl items-center gap-4">
              <div><div className="text-muted">Total (tax added at the counter)</div><div className="font-display text-4xl font-extrabold">{money(total)}</div></div>
              <Button size="xl" className="ml-auto !h-20 !px-10 !text-2xl" loading={busy} disabled={!lines.length} onClick={() => void place()}>Place order</Button>
            </div>
          </div>
        </div>
      )}

      {step === 'done' && done && (
        <button className="grid h-full w-full place-items-center bg-gradient-to-br from-primary to-primary-deep p-10 text-center text-white" onClick={reset}>
          <div>
            <span className="mx-auto grid size-24 place-items-center rounded-full bg-white text-primary"><Check className="size-14" /></span>
            <div className="mt-8 text-2xl font-semibold text-white/85">Your order number</div>
            <div className="font-display text-[9rem] font-extrabold leading-none">{done.number}</div>
            <div className="mt-6 text-3xl font-bold">{done.status === 'pending' ? `Please pay ${money(done.total)} at the counter` : 'We are preparing your food'}</div>
            <div className="mt-3 text-xl text-white/80">Watch the screen for your number. Thank you{name ? `, ${name}` : ''}!</div>
            <div className="mt-10 text-lg text-white/60">Tap anywhere to start a new order</div>
          </div>
        </button>
      )}

      {offer && (
        <div className="fixed inset-0 z-40 grid place-items-center bg-black/50 p-6" onClick={() => setOffer(null)}>
          <div className="animate-pop w-full max-w-xl overflow-hidden rounded-[var(--k-r2)] bg-surface text-center" onClick={(e) => e.stopPropagation()}>
            <div className="grid h-56 place-items-center text-white" style={{ background: offer.imageUrl ? `url(${offer.imageUrl}) center/cover` : `linear-gradient(135deg, ${offer.color || 'var(--primary)'}, #000a)` }}>{!offer.imageUrl && <span className="text-8xl">{offer.emoji}</span>}</div>
            <div className="p-8">
              <div className="font-display text-5xl font-extrabold text-primary">{offer.discountLabel}</div>
              <div className="mt-2 font-display text-3xl font-extrabold">{offer.title}</div>
              {offer.description && <p className="mt-3 text-xl text-muted">{offer.description}</p>}
              {offer.promoCode && <div className="mx-auto mt-5 w-fit rounded-2xl border-2 border-dashed border-primary px-6 py-3 font-display text-2xl font-extrabold tracking-widest">{offer.promoCode}</div>}
              <p className="mt-4 text-muted">Show this at the counter when you pay.</p>
              <Button size="xl" className="mt-6 !h-16 w-full !text-xl" onClick={() => setOffer(null)}>Continue ordering</Button>
            </div>
          </div>
        </div>
      )}
      {item && <KioskItem item={item} groups={menu.modifierGroups.filter((g) => item.modifierGroupIds.includes(g.id))} quickNotes={quickNotes} money={money} variant={layout.popup} showImage={layout.popupImage} onClose={() => setItem(null)} onAdd={add} />}
      {editNote && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/50 sm:items-center" onClick={() => setEditNote(null)}>
          <div className="animate-pop w-full max-w-2xl rounded-t-[var(--k-r2)] bg-surface p-7 sm:rounded-[var(--k-r2)]" onClick={(e) => e.stopPropagation()}>
            <h2 className="font-display text-3xl font-extrabold">{editNote.name}</h2>
            <NoteEditor initial={editNote.note} quickNotes={quickNotes} onSave={(n) => setLineNote(editNote, n)} onCancel={() => setEditNote(null)} />
          </div>
        </div>
      )}
     </div>
    </ThemeRoot>
  )
}

function KioskChoice({ icon, label, onClick, className = '' }: { icon: React.ReactNode; label: string; onClick: () => void; className?: string }) {
  return <button onClick={onClick} className={`flex h-44 flex-col items-center justify-center gap-4 rounded-[var(--k-r2)] bg-white text-primary-deep shadow-2xl transition active:scale-95 ${className}`}>{icon}<span className="font-display text-3xl font-extrabold">{label}</span></button>
}

function KioskItem({ item, groups, quickNotes, money, variant, showImage, onClose, onAdd }: { item: KioskDish; groups: ModGroup[]; quickNotes: string[]; money: (n: number) => string; variant: KioskLayout['popup']; showImage: boolean; onClose: () => void; onAdd: (l: Omit<Line, 'key'>) => void }) {
  const [picked, setPicked] = useState<Record<string, string[]>>({})
  const [note, setNote] = useState('')
  const [qty, setQty] = useState(1)
  const base = item.discountPercent ? round2((item.price * (100 - item.discountPercent)) / 100) : Number(item.price)
  const mods = useMemo(() => groups.flatMap((g) => g.modifiers.filter((m) => picked[g.id]?.includes(m.id))), [groups, picked])
  const unit = round2(base + mods.reduce((s, m) => s + m.priceDelta, 0))
  const missing = groups.find((g) => (picked[g.id]?.length ?? 0) < g.minSelect)
  const toggle = (g: ModGroup, id: string) => setPicked((p) => {
    const cur = p[g.id] ?? []
    if (g.maxSelect === 1) return { ...p, [g.id]: cur[0] === id && g.minSelect === 0 ? [] : [id] }
    if (cur.includes(id)) return { ...p, [g.id]: cur.filter((x) => x !== id) }
    return cur.length >= g.maxSelect ? p : { ...p, [g.id]: [...cur, id] }
  })
  return (
    <div className={cx('fixed inset-0 z-40 flex justify-center bg-black/50', variant === 'center' ? 'items-end sm:items-center sm:p-6' : 'items-end')} onClick={onClose}>
      <div className={cx('animate-pop flex w-full flex-col overflow-hidden bg-surface',
        variant === 'full' ? 'h-full max-h-full' : variant === 'sheet' ? 'max-h-[88dvh] rounded-t-[var(--k-r2)]' : 'max-h-[92dvh] max-w-3xl rounded-t-[var(--k-r2)] sm:rounded-[var(--k-r2)]')} onClick={(e) => e.stopPropagation()}>
        <div className="relative shrink-0">
          {showImage ? (item.imageUrl ? <img src={item.imageUrl} alt="" className={cx('w-full object-cover', variant === 'full' ? 'h-[38dvh]' : 'h-64')} /> : <div className="grid h-48 place-items-center bg-surface-2 text-8xl">{item.emoji}</div>) : <div className="h-20" />}
          <button onClick={onClose} className="absolute right-5 top-5 grid size-14 place-items-center rounded-full bg-white/95 text-stone-800 shadow-lg" aria-label="Close"><X className="size-7" /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-7">
          <h2 className="font-display text-4xl font-extrabold">{item.name}</h2>
          <div className="mt-2 flex flex-wrap gap-2"><DishBadges item={item} inline /></div>
          {item.description && <p className="mt-2 text-lg text-muted">{item.description}</p>}
          {groups.map((g) => (
            <div key={g.id} className="mt-7">
              <div className="mb-3 flex items-baseline justify-between"><span className="text-2xl font-bold">{g.name}</span><span className="text-muted">{g.minSelect ? 'Required' : 'Optional'}</span></div>
              <div className="grid grid-cols-2 gap-3">
                {g.modifiers.filter((m) => m.isAvailable).map((m) => <button key={m.id} onClick={() => toggle(g, m.id)} className={cx('min-h-20 rounded-3xl border-[3px] px-5 text-left text-lg font-bold transition', picked[g.id]?.includes(m.id) ? 'border-primary bg-primary-soft' : 'border-line')}>{m.name}{m.priceDelta !== 0 && <span className="block text-base font-semibold text-muted">+{money(m.priceDelta)}</span>}</button>)}
              </div>
            </div>
          ))}
          <div className="mt-7">
            <div className="mb-3 flex items-baseline justify-between"><span className="flex items-center gap-2 text-2xl font-bold"><ChefHat className="size-6 text-primary" />Instructions for the chef</span><span className="text-muted">Optional</span></div>
            <NoteChips value={note} quickNotes={quickNotes} onChange={setNote} />
          </div>
        </div>
        <div className="flex items-center gap-4 border-t border-line p-6">
          <div className="flex items-center gap-2 rounded-3xl bg-surface-2 p-2"><button className="grid size-16 place-items-center rounded-2xl bg-surface" onClick={() => setQty((q) => Math.max(1, q - 1))}><Minus className="size-7" /></button><span className="w-12 text-center text-3xl font-extrabold">{qty}</span><button className="grid size-16 place-items-center rounded-2xl bg-surface" onClick={() => setQty((q) => q + 1)}><Plus className="size-7" /></button></div>
          <Button size="xl" className="!h-20 flex-1 !text-2xl" disabled={!!missing} onClick={() => onAdd({ itemId: item.id, name: item.name, unit, qty, modifierIds: mods.map((m) => m.id), modifierNames: mods.map((m) => m.name), note: note.trim(), emoji: item.emoji, imageUrl: item.imageUrl })}>{missing ? `Choose ${missing.name}` : `Add · ${money(unit * qty)}`}</Button>
        </div>
      </div>
    </div>
  )
}

/** Adds or removes one quick instruction in a comma-separated note, keeping anything typed by hand. */
function toggleChip(note: string, chip: string) {
  const parts = note.split(',').map((x) => x.trim()).filter(Boolean)
  const next = parts.includes(chip) ? parts.filter((x) => x !== chip) : [...parts, chip]
  return next.join(', ').slice(0, 200)
}

/** One-tap instructions plus a free-text box, both feeding the same note. */
function NoteChips({ value, quickNotes, onChange }: { value: string; quickNotes: string[]; onChange: (v: string) => void }) {
  const parts = value.split(',').map((x) => x.trim())
  return (
    <>
      {quickNotes.length > 0 && <div className="flex flex-wrap gap-2.5">
        {quickNotes.map((c) => {
          const on = parts.includes(c)
          return <button key={c} type="button" onClick={() => onChange(toggleChip(value, c))} className={cx('min-h-14 rounded-2xl border-[3px] px-5 text-lg font-bold transition', on ? 'border-primary bg-primary-soft text-primary-deep' : 'border-line')}>{on && <Check className="mr-1.5 inline size-5" />}{c}</button>
        })}
      </div>}
      <input value={value} maxLength={200} onChange={(e) => onChange(e.target.value)} placeholder="Or type your own, e.g. no peanuts, well done" className="mt-3 h-16 w-full rounded-2xl border-2 border-line bg-surface px-5 text-xl outline-none focus:border-primary" />
    </>
  )
}

function NoteEditor({ initial, quickNotes, onSave, onCancel }: { initial: string; quickNotes: string[]; onSave: (note: string) => void; onCancel: () => void }) {
  const [note, setNote] = useState(initial)
  return (
    <div className="mt-5">
      <div className="mb-3 flex items-center gap-2 text-xl font-bold"><ChefHat className="size-6 text-primary" />Instructions for the chef</div>
      <NoteChips value={note} quickNotes={quickNotes} onChange={setNote} />
      <div className="mt-6 flex gap-3">
        <Button size="xl" variant="secondary" className="!h-16 flex-1 !text-xl" onClick={onCancel}>Cancel</Button>
        {initial && <Button size="xl" variant="secondary" className="!h-16 flex-1 !text-xl" onClick={() => onSave('')}>Remove</Button>}
        <Button size="xl" className="!h-16 flex-1 !text-xl" onClick={() => onSave(note.trim())}>Save</Button>
      </div>
    </div>
  )
}

/** Popular / chef’s special / spicy / vegetarian markers on dish cards and in the dish sheet. */
function DishBadges({ item, inline }: { item: KioskDish; inline?: boolean }) {
  const tags = [
    item.isPopular && { label: '★ Popular', cls: 'text-amber-600' },
    item.isChefSpecial && { label: '👨‍🍳 Chef’s special', cls: 'text-primary-deep' },
    item.isSpicy && { label: '🌶 Spicy', cls: 'text-red-600' },
    item.isVegetarian && { label: '🌿 Vegetarian', cls: 'text-green-700' },
  ].filter(Boolean) as { label: string; cls: string }[]
  if (!tags.length) return null
  if (inline) return <>{tags.map((t) => <span key={t.label} className={cx('rounded-full bg-surface-2 px-3 py-1 text-sm font-bold', t.cls)}>{t.label}</span>)}</>
  return <span className="absolute left-3 top-3 flex flex-col items-start gap-1">{tags.map((t) => <span key={t.label} className={cx('rounded-full bg-white/95 px-3 py-1 text-xs font-bold shadow', t.cls)}>{t.label}</span>)}</span>
}
