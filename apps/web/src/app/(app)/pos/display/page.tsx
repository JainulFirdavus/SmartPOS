'use client'

import { useEffect, useRef, useState } from 'react'
import { DeviceGate } from '@/components/device-gate'
import { ThemeRoot } from '@/components/theme'
import { Button, Input } from '@/components/ui'
import { api } from '@/lib/api'
import { connect } from '@/lib/socket'
import { money as fmt } from '@/lib/format'

type Cart = { items: { id: string; name: string; qty: number; price: number; emoji?: string }[]; subtotal: number; discount: number; tax: number; taxLabel?: string; total: number; cashier?: string; label?: string }
type Promo = { id: string; title: string; description: string | null; discountLabel: string; emoji: string; color: string; imageUrl: string | null }

/** Customer-facing second screen (ported from POS CustomerDisplay): live cart, totals, DuitNow QR prompt, promotions. */
export default function CustomerDisplayPage() {
  return <DeviceGate types={['DISPLAY']} theme="kiosk" label="Customer display">{(token) => <Display token={token} />}</DeviceGate>
}

function Display({ token }: { token: string }) {
  const [code, setCode] = useState<string | null>(null)
  const [input, setInput] = useState('')
  const [cart, setCart] = useState<Cart | null>(null)
  const [msg, setMsg] = useState<{ text: string; kind?: string; amount?: number } | null>(null)
  const [thanks, setThanks] = useState<{ total: number; change: number } | null>(null)
  const [info, setInfo] = useState<{ name: string; logo: string | null; accent: string; currency: string; ticker: string; qr: string; promos: Promo[] } | null>(null)
  const [slide, setSlide] = useState(0)
  const msgTimer = useRef<number | null>(null)

  useEffect(() => { try { setCode(localStorage.getItem('rp.display.code')) } catch { /* ignore */ } }, [])
  useEffect(() => {
    Promise.all([api('/catalog/menu', { token }), api('/orders/settings', { token })]).then(([m, s]) => setInfo({ name: m.restaurant.name, logo: m.restaurant.logoUrl, accent: m.restaurant.accentColor, currency: s.currency, ticker: s.ticker, qr: s.duitnowQrImage, promos: m.promotions ?? [] })).catch(() => {})
  }, [token])
  useEffect(() => {
    if (!code) return
    const s = connect(token)
    s.on('connect', () => { s.emit('display:join', { code }); s.emit('display:request', { code }) })
    s.on('cart:update', (c: Cart) => { setCart(c); setThanks(null) })
    s.on('display:message', (m: { text: string; kind?: string; amount?: number; duration?: number }) => {
      setMsg(m?.text ? m : null)
      if (msgTimer.current) clearTimeout(msgTimer.current)
      if (m?.text) msgTimer.current = window.setTimeout(() => setMsg(null), m.duration ?? 10000)
    })
    s.on('sale:complete', (d: { total: number; change: number }) => { setThanks(d); setMsg(null); setTimeout(() => setThanks(null), 8000) })
    return () => { s.disconnect() }
  }, [code, token])
  useEffect(() => {
    if (!info?.promos.length) return
    const t = setInterval(() => setSlide((n) => (n + 1) % info.promos.length), 6000)
    return () => clearInterval(t)
  }, [info?.promos.length])

  const money = (n: number) => fmt(n, info?.currency ?? 'MYR')
  if (!code) return (
    <ThemeRoot theme="kiosk" className="grid min-h-dvh place-items-center p-6">
      <div className="w-full max-w-sm text-center">
        <h1 className="font-display text-3xl font-extrabold">Connect to a POS</h1>
        <p className="mt-2 text-muted">On the POS open the menu (⋮) and type the customer display code shown there.</p>
        <Input value={input} onChange={(e) => setInput(e.target.value.trim())} className="mt-6 !h-16 text-center font-display text-3xl tracking-widest" placeholder="code" />
        <Button size="lg" className="mt-4" full disabled={input.length < 6} onClick={() => { localStorage.setItem('rp.display.code', input); setCode(input) }}>Connect</Button>
      </div>
    </ThemeRoot>
  )

  const promo = info?.promos[slide]
  const hasItems = !!cart?.items.length
  return (
    <ThemeRoot theme="kiosk" accent={info?.accent} className="grid h-dvh grid-cols-1 overflow-hidden md:grid-cols-[1.2fr_1fr]">
      <section className="relative hidden flex-col justify-between overflow-hidden bg-gradient-to-br from-primary to-primary-deep p-10 text-white md:flex">
        <div className="flex items-center gap-3">{info?.logo ? <img src={info.logo} alt="" className="size-14 rounded-2xl bg-white object-cover" /> : <span className="grid size-14 place-items-center rounded-2xl bg-white/20 font-display text-2xl font-extrabold">{info?.name.charAt(0)}</span>}<span className="font-display text-2xl font-extrabold">{info?.name}</span></div>
        {promo ? (
          <div key={promo.id} className="animate-pop">
            <div className="text-7xl">{promo.emoji}</div>
            <div className="mt-6 font-display text-6xl font-extrabold leading-none">{promo.discountLabel}</div>
            <div className="mt-4 text-3xl font-bold">{promo.title}</div>
            {promo.description && <p className="mt-3 max-w-lg text-lg text-white/80">{promo.description}</p>}
          </div>
        ) : <div className="font-display text-5xl font-extrabold">Welcome!</div>}
        {info?.ticker && <div className="overflow-hidden whitespace-nowrap rounded-2xl bg-black/15 py-3 text-lg font-semibold"><div className="inline-block animate-[marquee_25s_linear_infinite] pl-[100%]">{info.ticker}</div></div>}
      </section>
      <section className="flex min-h-0 flex-col bg-surface">
        {thanks ? (
          <div className="grid flex-1 place-items-center p-8 text-center"><div><div className="text-7xl">🙏</div><div className="mt-4 font-display text-4xl font-extrabold">Thank you!</div>{thanks.change > 0 && <div className="mt-4 text-2xl">Your change: <b>{money(thanks.change)}</b></div>}</div></div>
        ) : msg?.kind === 'qr' ? (
          <div className="grid flex-1 place-items-center p-8 text-center"><div><div className="font-display text-2xl font-bold">{msg.text}</div>{info?.qr && <img src={info.qr} alt="DuitNow QR" className="mx-auto my-6 size-72 rounded-3xl bg-white object-contain p-3 shadow-xl" />}<div className="font-display text-5xl font-extrabold">{money(msg.amount ?? 0)}</div></div></div>
        ) : (
          <>
            <div className="border-b border-line px-6 py-5"><div className="text-sm font-bold uppercase tracking-widest text-primary">{cart?.label || 'Your order'}</div>{cart?.cashier && <div className="text-sm text-muted">Served by {cart.cashier}</div>}</div>
            <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
              {hasItems ? cart!.items.map((i) => <div key={i.id} className="flex items-center justify-between border-b border-line py-3 text-lg"><span><b>{i.qty}×</b> {i.name}</span><span className="font-semibold tabular">{money(i.qty * i.price)}</span></div>) : <div className="grid h-full place-items-center text-center text-muted"><div><div className="text-6xl">🍽️</div><div className="mt-3 text-xl">Your items will appear here</div></div></div>}
            </div>
            {msg?.text && <div className="mx-6 mb-3 rounded-2xl bg-primary-soft px-5 py-4 text-center text-lg font-bold text-primary-deep">{msg.text}</div>}
            <div className="border-t border-line bg-surface-2 px-6 py-5">
              {hasItems && <>
                <div className="flex justify-between text-lg text-muted"><span>Subtotal</span><span>{money(cart!.subtotal)}</span></div>
                {cart!.discount > 0 && <div className="flex justify-between text-lg text-success"><span>Discount</span><span>-{money(cart!.discount)}</span></div>}
                {cart!.tax > 0 && <div className="flex justify-between text-lg text-muted"><span>{cart!.taxLabel ?? 'Tax'}</span><span>{money(cart!.tax)}</span></div>}
              </>}
              <div className="mt-2 flex items-end justify-between"><span className="text-xl font-bold">Total</span><span className="font-display text-5xl font-extrabold tabular">{money(cart?.total ?? 0)}</span></div>
            </div>
          </>
        )}
      </section>
      <style>{'@keyframes marquee { from { transform: translateX(0) } to { transform: translateX(-100%) } }'}</style>
    </ThemeRoot>
  )
}
