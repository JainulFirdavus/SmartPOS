'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Check, Expand, Minus, Plus, ShoppingBag, Trash2, UtensilsCrossed, X } from 'lucide-react'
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

type Menu = { restaurant: { name: string; logoUrl: string | null; accentColor: string; kioskHeadline: string; kioskImageUrl: string | null; coverImageUrl: string | null; currency: string }; categories: { id: string; name: string; emoji: string; imageUrl: string | null; items: (MenuItem & { description: string | null })[] }[]; modifierGroups: ModGroup[]; promotions: Promo[] }
type Promo = { id: string; title: string; description: string | null; discountLabel: string; promoCode: string | null; imageUrl: string | null; emoji: string; color: string }
type Line = { key: string; itemId: string; name: string; unit: number; qty: number; modifierIds: string[]; modifierNames: string[]; emoji: string; imageUrl: string | null }
type Step = 'attract' | 'menu' | 'review' | 'done'
const IDLE_MS = 90_000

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
  const [item, setItem] = useState<Menu['categories'][number]['items'][number] | null>(null)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<{ number: string; status: string; total: number } | null>(null)
  const [slide, setSlide] = useState(0)
  const [offer, setOffer] = useState<Promo | null>(null)
  const idle = useRef<number | null>(null)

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

  const reset = useCallback(() => {
    setStep('attract')
    setLines([])
    setName('')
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

  const add = (l: Omit<Line, 'key'>) => {
    const key = `${l.itemId}|${[...l.modifierIds].sort().join(',')}`
    setLines((x) => (x.some((y) => y.key === key) ? x.map((y) => (y.key === key ? { ...y, qty: y.qty + l.qty } : y)) : [...x, { ...l, key }]))
    setItem(null)
  }

  async function place() {
    setBusy(true)
    try {
      const r = await api<{ number: string; status: string; total: number; trackingToken: string }>('/orders/kiosk/orders', { body: { type, customerName: name.trim() || undefined, lines: lines.map((l) => ({ itemId: l.itemId, qty: l.qty, modifierIds: l.modifierIds })) }, token })
      setDone({ number: r.number, status: r.status, total })
      setStep('done')
      // Print the queue slip on a Bluetooth/USB printer if this kiosk has one.
      const mode = localPrinterMode('browser')
      if ((mode === 'bluetooth' || mode === 'usb') && settings) {
        const slip = kitchenTicketBytes({ number: r.number, channel: 'KIOSK', orderType: type, createdAt: new Date(), customerName: name || null, items: lines.map((l) => ({ name: l.name, qty: l.qty, modifiers: l.modifierNames })) }, settings.printer.width)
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
    <ThemeRoot theme="kiosk" accent={r.accentColor} className="no-select h-dvh overflow-hidden">
      {step === 'attract' && (
        <div role="button" tabIndex={0} className="relative flex h-full w-full cursor-pointer flex-col items-center justify-end overflow-y-auto text-white [@media(max-height:820px)]:justify-center" onClick={() => setStep('menu')} onKeyDown={(e) => e.key === 'Enter' && setStep('menu')}>
          <div className="absolute inset-0 bg-gradient-to-br from-primary to-primary-deep" />
          {(r.kioskImageUrl || r.coverImageUrl) && <img src={r.kioskImageUrl || r.coverImageUrl!} alt="" className="absolute inset-0 size-full object-cover opacity-70" />}
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
          <div className="relative w-full max-w-3xl p-10 pb-16 text-center [@media(max-height:820px)]:py-6">
            {r.logoUrl ? <img src={r.logoUrl} alt="" className="mx-auto mb-6 size-28 rounded-[32px] bg-white object-cover shadow-2xl [@media(max-height:820px)]:hidden" /> : <div className="mx-auto mb-6 grid size-28 place-items-center rounded-[32px] bg-white/20 font-display text-5xl font-extrabold backdrop-blur [@media(max-height:820px)]:hidden">{r.name.charAt(0)}</div>}
            <h1 className="font-display text-6xl font-extrabold leading-tight sm:text-7xl [@media(max-height:820px)]:text-5xl">{r.kioskHeadline || 'Order here'}</h1>
            <p className="mt-3 text-2xl text-white/85">{r.name}</p>
            {promos.length > 0 && (() => {
              const p = promos[slide % promos.length]
              return (
                <div key={p.id} className="animate-pop mx-auto mt-8 flex max-w-2xl items-center gap-5 rounded-[32px] border border-white/25 bg-white/15 p-5 text-left backdrop-blur-xl">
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
          <div className="flex min-h-0 flex-1">
            <nav className="w-40 shrink-0 overflow-y-auto border-r border-line bg-surface p-3 scrollbar-none sm:w-52">
              {menu.categories.map((c) => (
                <button key={c.id} onClick={() => setCat(c.id)} className={cx('mb-2 flex w-full flex-col items-center gap-2 rounded-3xl p-4 text-center font-bold transition', cat === c.id ? 'bg-primary text-on-primary shadow-lg' : 'hover:bg-surface-2')}>
                  {c.imageUrl ? <img src={c.imageUrl} alt="" className="size-16 rounded-2xl object-cover" /> : <span className="text-4xl">{c.emoji}</span>}
                  <span className="text-sm leading-tight">{c.name}</span>
                </button>
              ))}
            </nav>
            <main className="min-w-0 flex-1 overflow-y-auto p-6 pb-36 scroll-thin">
              {promos.length > 0 && (
                <section className="mb-7">
                  <h2 className="mb-3 font-display text-2xl font-extrabold">✨ Today’s offers</h2>
                  <div className="flex gap-4 overflow-x-auto pb-2 scrollbar-none">
                    {promos.map((p) => (
                      <button key={p.id} onClick={() => setOffer(p)} className="relative flex min-h-36 w-80 shrink-0 flex-col justify-end overflow-hidden rounded-[28px] p-5 text-left text-white shadow-card transition active:scale-[.98]" style={{ background: p.imageUrl ? `linear-gradient(180deg, #0000 20%, #000b), url(${p.imageUrl}) center/cover` : `linear-gradient(135deg, ${p.color || 'var(--primary)'}, color-mix(in srgb, ${p.color || 'var(--primary)'} 55%, #000))` }}>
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
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 2xl:grid-cols-4">
                {current?.items.map((i) => (
                  <button key={i.id} disabled={!i.isAvailable} onClick={() => setItem(i)} className="relative flex flex-col overflow-hidden rounded-[28px] border border-line bg-surface text-left shadow-card transition active:scale-[.97] disabled:opacity-40">
                    {i.imageUrl ? <img src={i.imageUrl} alt="" className="aspect-[4/3] w-full object-cover" /> : <div className="grid aspect-[4/3] place-items-center bg-surface-2 text-6xl">{i.emoji}</div>}
                    <div className="flex flex-1 flex-col p-4">
                      <span className="text-lg font-bold leading-tight">{i.name}</span>
                      <span className="mt-auto pt-2 font-display text-xl font-extrabold text-primary">{money(i.discountPercent ? round2(i.price * (100 - i.discountPercent) / 100) : i.price)}</span>
                    </div>
                    {!i.isAvailable && <span className="absolute inset-x-0 top-1/3 text-center text-xl font-extrabold uppercase text-danger">Sold out</span>}
                    {i.isPopular && <span className="absolute left-3 top-3 rounded-full bg-white/95 px-3 py-1 text-xs font-bold text-amber-600 shadow">★ Popular</span>}
                  </button>
                ))}
              </div>
            </main>
          </div>
          {count > 0 && (
            <div className="fixed inset-x-0 bottom-0 border-t border-line bg-surface/95 p-5 backdrop-blur">
              <button onClick={() => setStep('review')} className="mx-auto flex h-20 w-full max-w-3xl items-center gap-4 rounded-[28px] bg-primary px-6 text-on-primary shadow-2xl transition active:scale-[.99]">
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
                <div key={l.key} className="flex items-center gap-4 rounded-[28px] border border-line bg-surface p-4">
                  {l.imageUrl ? <img src={l.imageUrl} alt="" className="size-20 rounded-2xl object-cover" /> : <span className="grid size-20 place-items-center rounded-2xl bg-surface-2 text-4xl">{l.emoji}</span>}
                  <div className="min-w-0 flex-1"><div className="text-xl font-bold">{l.name}</div>{l.modifierNames.length > 0 && <div className="text-muted">{l.modifierNames.join(' · ')}</div>}<div className="font-bold text-primary">{money(l.unit * l.qty)}</div></div>
                  <div className="flex items-center gap-2 rounded-2xl bg-surface-2 p-1.5">
                    <button className="grid size-14 place-items-center rounded-xl bg-surface" onClick={() => setLines((x) => x.map((y) => (y.key === l.key ? { ...y, qty: y.qty - 1 } : y)).filter((y) => y.qty > 0))}>{l.qty === 1 ? <Trash2 className="size-6 text-danger" /> : <Minus className="size-6" />}</button>
                    <span className="w-10 text-center text-2xl font-extrabold">{l.qty}</span>
                    <button className="grid size-14 place-items-center rounded-xl bg-surface" onClick={() => setLines((x) => x.map((y) => (y.key === l.key ? { ...y, qty: y.qty + 1 } : y)))}><Plus className="size-6" /></button>
                  </div>
                </div>
              ))}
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
          <div className="animate-pop w-full max-w-xl overflow-hidden rounded-[40px] bg-surface text-center" onClick={(e) => e.stopPropagation()}>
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
      {item && <KioskItem item={item} groups={menu.modifierGroups.filter((g) => item.modifierGroupIds.includes(g.id))} money={money} onClose={() => setItem(null)} onAdd={add} />}
    </ThemeRoot>
  )
}

function KioskChoice({ icon, label, onClick, className = '' }: { icon: React.ReactNode; label: string; onClick: () => void; className?: string }) {
  return <button onClick={onClick} className={`flex h-44 flex-col items-center justify-center gap-4 rounded-[36px] bg-white text-primary-deep shadow-2xl transition active:scale-95 ${className}`}>{icon}<span className="font-display text-3xl font-extrabold">{label}</span></button>
}

function KioskItem({ item, groups, money, onClose, onAdd }: { item: Menu['categories'][number]['items'][number]; groups: ModGroup[]; money: (n: number) => string; onClose: () => void; onAdd: (l: Omit<Line, 'key'>) => void }) {
  const [picked, setPicked] = useState<Record<string, string[]>>({})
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
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/50 sm:items-center" onClick={onClose}>
      <div className="animate-pop flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-[40px] bg-surface sm:rounded-[40px]" onClick={(e) => e.stopPropagation()}>
        <div className="relative">
          {item.imageUrl ? <img src={item.imageUrl} alt="" className="h-72 w-full object-cover" /> : <div className="grid h-56 place-items-center bg-surface-2 text-8xl">{item.emoji}</div>}
          <button onClick={onClose} className="absolute right-5 top-5 grid size-14 place-items-center rounded-full bg-white/95 text-stone-800 shadow-lg" aria-label="Close"><X className="size-7" /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-7">
          <h2 className="font-display text-4xl font-extrabold">{item.name}</h2>
          {item.description && <p className="mt-2 text-lg text-muted">{item.description}</p>}
          {groups.map((g) => (
            <div key={g.id} className="mt-7">
              <div className="mb-3 flex items-baseline justify-between"><span className="text-2xl font-bold">{g.name}</span><span className="text-muted">{g.minSelect ? 'Required' : 'Optional'}</span></div>
              <div className="grid grid-cols-2 gap-3">
                {g.modifiers.filter((m) => m.isAvailable).map((m) => <button key={m.id} onClick={() => toggle(g, m.id)} className={cx('min-h-20 rounded-3xl border-[3px] px-5 text-left text-lg font-bold transition', picked[g.id]?.includes(m.id) ? 'border-primary bg-primary-soft' : 'border-line')}>{m.name}{m.priceDelta !== 0 && <span className="block text-base font-semibold text-muted">+{money(m.priceDelta)}</span>}</button>)}
              </div>
            </div>
          ))}
        </div>
        <div className="flex items-center gap-4 border-t border-line p-6">
          <div className="flex items-center gap-2 rounded-3xl bg-surface-2 p-2"><button className="grid size-16 place-items-center rounded-2xl bg-surface" onClick={() => setQty((q) => Math.max(1, q - 1))}><Minus className="size-7" /></button><span className="w-12 text-center text-3xl font-extrabold">{qty}</span><button className="grid size-16 place-items-center rounded-2xl bg-surface" onClick={() => setQty((q) => q + 1)}><Plus className="size-7" /></button></div>
          <Button size="xl" className="!h-20 flex-1 !text-2xl" disabled={!!missing} onClick={() => onAdd({ itemId: item.id, name: item.name, unit, qty, modifierIds: mods.map((m) => m.id), modifierNames: mods.map((m) => m.name), emoji: item.emoji, imageUrl: item.imageUrl })}>{missing ? `Choose ${missing.name}` : `Add · ${money(unit * qty)}`}</Button>
        </div>
      </div>
    </div>
  )
}
