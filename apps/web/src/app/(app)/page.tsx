import Link from 'next/link'
import { ArrowRight, BarChart3, Bell, ChefHat, CreditCard, LayoutGrid, MonitorSmartphone, Printer, QrCode, ScanLine, ShieldCheck, Smartphone, Store, Tablet, Users, Zap } from 'lucide-react'
import { MarketingFooter, MarketingNav } from '@/components/marketing'
import { Button } from '@/components/ui'

const FEATURES = [
  { icon: LayoutGrid, title: 'Point of Sale', text: 'Fast touch POS with table map, open bills, split & merge, discounts, cash rounding and receipts.' },
  { icon: QrCode, title: 'QR table ordering', text: 'Guests scan, browse a beautiful menu and order. Orders pop up on the POS with a sound.' },
  { icon: Tablet, title: 'Self-ordering kiosk', text: 'A bright kiosk that takes orders and prints queue numbers while your team cooks.' },
  { icon: ChefHat, title: 'Kitchen display', text: 'Tickets by station with timers. Bump to ready and the guest’s phone updates instantly.' },
  { icon: Smartphone, title: 'Mobile POS & printing', text: 'Take orders at the table from a phone and print to a Bluetooth printer on the spot.' },
  { icon: BarChart3, title: 'Reports & exports', text: 'Daily sales, top dishes, hourly trends, staff and channels — export to Excel for accounting.' },
  { icon: Users, title: 'Staff & roles', text: 'Owners, managers, cashiers, waiters and kitchen, each with a PIN and the right access.' },
  { icon: ShieldCheck, title: 'Audit trail', text: 'Voids, discounts, drawer opens and logins are recorded with who and when.' },
]

export default function Home() {
  return (
    <div className="bg-white">
      <MarketingNav />
      <section className="relative overflow-hidden">
        <div className="pointer-events-none absolute -right-40 -top-40 size-[620px] rounded-full bg-gradient-to-br from-orange-200/70 via-orange-100/40 to-transparent blur-3xl" />
        <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-4 py-16 sm:px-6 lg:grid-cols-2 lg:py-24">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full bg-primary-soft px-3 py-1.5 text-xs font-bold text-primary-deep"><Zap className="size-3.5" /> 30-day free trial · no card needed</span>
            <h1 className="mt-5 font-display text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-6xl">
              Run your whole restaurant <span className="text-primary">from one screen.</span>
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted">POS, QR table ordering, self-ordering kiosk and kitchen display — all web-based, all in sync. Works on the tablets, phones and PCs you already have.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/signup"><Button size="lg" icon={<ArrowRight className="size-5" />}>Start free trial</Button></Link>
              <Link href="/pricing"><Button size="lg" variant="secondary">See plans</Button></Link>
            </div>
            <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted">
              <span>✓ SST & cash rounding</span><span>✓ DuitNow QR</span><span>✓ Thermal printers</span><span>✓ Excel exports</span>
            </div>
          </div>
          <HeroMock />
        </div>
      </section>

      <section id="features" className="bg-[#faf7f2] py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <div className="text-xs font-bold uppercase tracking-[.16em] text-primary">Everything in one place</div>
            <h2 className="mt-2 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">Built for busy service</h2>
            <p className="mt-3 text-muted">Every screen talks to every other screen in real time. An order from a table, the kiosk or the counter reaches the kitchen in under a second.</p>
          </div>
          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map((f) => (
              <div key={f.title} className="rounded-3xl border border-line bg-white p-6 shadow-card transition hover:-translate-y-0.5">
                <span className="grid size-12 place-items-center rounded-2xl bg-primary-soft text-primary-deep"><f.icon className="size-6" /></span>
                <h3 className="mt-4 font-display text-lg font-bold">{f.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">{f.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="channels" className="py-20">
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-2">
          <div className="order-2 lg:order-1">
            <div className="grid grid-cols-3 gap-3">
              {[{ icon: QrCode, l: 'Guest scans' }, { icon: Bell, l: 'POS chimes' }, { icon: ChefHat, l: 'Kitchen cooks' }, { icon: ScanLine, l: 'Kiosk orders' }, { icon: Printer, l: 'Ticket prints' }, { icon: CreditCard, l: 'Bill is paid' }].map((s, i) => (
                <div key={s.l} className="flex flex-col items-center gap-2 rounded-3xl border border-line bg-white p-5 text-center shadow-card">
                  <span className="grid size-11 place-items-center rounded-2xl bg-primary text-white"><s.icon className="size-5" /></span>
                  <span className="text-xs font-bold text-muted">{i + 1}. {s.l}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="order-1 lg:order-2">
            <div className="text-xs font-bold uppercase tracking-[.16em] text-primary">Ordering channels</div>
            <h2 className="mt-2 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">Table, kiosk, counter — one queue</h2>
            <p className="mt-4 text-muted">Print a QR code for every table. Guests open your menu in the browser — no app to install — pick dishes, choose options and send the order. Staff accept it on the POS, the kitchen sees it on the KDS and the guest watches the status live.</p>
            <ul className="mt-6 grid gap-3 text-sm">
              {['Dish photos, options and food labels (spicy, vegetarian, chef special)', 'Call-waiter and ask-for-bill buttons', 'Live order tracking with feedback after the meal', 'Loyalty points with the Connect add-on'].map((t) => <li key={t} className="flex gap-2"><span className="text-primary">●</span>{t}</li>)}
            </ul>
          </div>
        </div>
      </section>

      <section id="devices" className="bg-[#1c1917] py-20 text-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="max-w-2xl">
            <div className="text-xs font-bold uppercase tracking-[.16em] text-orange-400">Use the hardware you have</div>
            <h2 className="mt-2 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">Any tablet, phone or PC becomes a station</h2>
            <p className="mt-3 text-stone-400">Open the web app, enter the 6-digit pairing code from your admin portal, and the screen becomes a POS, kiosk, kitchen display or customer display.</p>
          </div>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[{ icon: Store, t: 'POS terminal', d: 'Windows, Mac, Android or iPad in a browser' }, { icon: MonitorSmartphone, t: 'Kiosk & displays', d: 'Full-screen kiosk, KDS and pickup screens' }, { icon: Smartphone, t: 'Mobile POS', d: 'Android phone + Bluetooth thermal printer' }, { icon: Printer, t: 'Printers & drawer', d: '58/80 mm ESC/POS: network, USB or Bluetooth' }].map((d) => (
              <div key={d.t} className="rounded-3xl border border-white/10 bg-white/5 p-6">
                <d.icon className="size-7 text-orange-400" />
                <div className="mt-4 font-display font-bold">{d.t}</div>
                <div className="mt-1 text-sm text-stone-400">{d.d}</div>
              </div>
            ))}
          </div>
          <div className="mt-10 flex flex-wrap gap-3">
            <Link href="/signup"><Button size="lg">Start free trial</Button></Link>
            <Link href="/pair"><Button size="lg" variant="secondary" className="!bg-white/10 !text-white !border-white/20">Pair this device</Button></Link>
          </div>
        </div>
      </section>
      <MarketingFooter />
    </div>
  )
}

function HeroMock() {
  const tiles = [['🍛', 'Nasi Kandar', '12.50'], ['🫓', 'Roti Canai', '1.80'], ['🍜', 'Mee Goreng', '8.50'], ['🧋', 'Teh Tarik', '2.80'], ['🍳', 'Nasi Goreng', '7.50'], ['🧃', 'Jus Tembikai', '5.00']]
  return (
    <div className="relative">
      <div className="rounded-[28px] border border-stone-800 bg-[#0f1115] p-3 shadow-[0_40px_80px_-30px_#0007]">
        <div className="flex gap-3">
          <div className="grid flex-1 grid-cols-3 gap-2">
            {tiles.map(([e, n, p]) => (
              <div key={n} className="rounded-2xl bg-[#171a21] p-3">
                <div className="text-2xl">{e}</div>
                <div className="mt-2 truncate text-xs font-bold text-white">{n}</div>
                <div className="text-xs text-orange-400">RM {p}</div>
              </div>
            ))}
          </div>
          <div className="hidden w-40 flex-col rounded-2xl bg-[#171a21] p-3 sm:flex">
            <div className="text-xs font-bold text-white">Table T4</div>
            <div className="mt-2 space-y-1.5 text-[11px] text-stone-400"><div className="flex justify-between"><span>2× Nasi Kandar</span><span>25.00</span></div><div className="flex justify-between"><span>2× Teh Tarik</span><span>5.60</span></div></div>
            <div className="mt-auto rounded-xl bg-orange-500 py-2 text-center text-xs font-bold text-white">Pay RM 32.45</div>
          </div>
        </div>
      </div>
      <div className="absolute -bottom-8 -left-4 w-44 rotate-[-4deg] rounded-[26px] border-4 border-stone-900 bg-white p-3 shadow-2xl sm:-left-10 sm:w-52">
        <div className="text-[10px] font-bold uppercase tracking-widest text-orange-500">Table T4</div>
        <div className="mt-1 font-display text-sm font-extrabold">Order #Q012</div>
        <div className="mt-2 rounded-xl bg-orange-50 px-2 py-1.5 text-[11px] font-bold text-orange-700">🍳 Your food is being prepared</div>
        <div className="mt-2 grid grid-cols-4 gap-1">{['📨', '✓', '🍳', '🔔'].map((i, n) => <span key={i} className={`grid h-7 place-items-center rounded-full text-xs ${n < 3 ? 'bg-orange-500 text-white' : 'bg-stone-100'}`}>{i}</span>)}</div>
      </div>
      <div className="absolute -right-2 -top-6 rounded-2xl bg-white px-4 py-3 shadow-xl sm:-right-6">
        <div className="flex items-center gap-2 text-sm font-bold"><span className="grid size-8 place-items-center rounded-xl bg-green-100 text-green-600"><Bell className="size-4" /></span>New QR order · T7</div>
      </div>
    </div>
  )
}
