'use client'

import Link from 'next/link'
import { useState } from 'react'
import { Menu as MenuIcon, X } from 'lucide-react'
import { Button } from './ui'
import { BRAND } from '@/lib/format'

export function Logo({ dark, size = 'md' }: { dark?: boolean; size?: 'sm' | 'md' }) {
  return (
    <Link href="/" className="flex items-center gap-2.5">
      <span className={`grid place-items-center rounded-xl bg-gradient-to-br from-orange-400 to-orange-600 font-display font-extrabold text-white shadow-[0_8px_20px_-8px_#f97316] ${size === 'sm' ? 'size-8 text-sm' : 'size-10 text-base'}`}>S</span>
      <span className={`font-display font-extrabold tracking-tight ${size === 'sm' ? 'text-base' : 'text-lg'} ${dark ? 'text-white' : 'text-ink'}`}>
        {BRAND.name} <span className="text-primary">{BRAND.suffix}</span>
      </span>
    </Link>
  )
}

const LINKS = [
  { href: '/#features', label: 'Product' },
  { href: '/#channels', label: 'Ordering' },
  { href: '/pricing', label: 'Pricing' },
  { href: '/#devices', label: 'Hardware' },
  { href: '/pricing#demo', label: 'Contact' },
]

export function MarketingNav() {
  const [open, setOpen] = useState(false)
  return (
    <header className="sticky top-0 z-40 border-b border-line/70 bg-white/85 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
        <Logo />
        <nav className="hidden items-center gap-1 md:flex">
          {LINKS.map((l) => <Link key={l.href} href={l.href} className="rounded-xl px-3 py-2 text-sm font-semibold text-muted transition hover:bg-surface-2 hover:text-ink">{l.label}</Link>)}
        </nav>
        <div className="hidden items-center gap-2 md:flex">
          <Link href="/login"><Button variant="ghost" size="sm">Sign in</Button></Link>
          <Link href="/signup"><Button size="sm">Start free trial</Button></Link>
        </div>
        <button className="grid size-10 place-items-center rounded-xl md:hidden" aria-label="Menu" onClick={() => setOpen((o) => !o)}>{open ? <X /> : <MenuIcon />}</button>
      </div>
      {open && (
        <div className="border-t border-line bg-white px-4 pb-4 md:hidden">
          {LINKS.map((l) => <Link key={l.href} href={l.href} onClick={() => setOpen(false)} className="block rounded-xl px-3 py-3 font-semibold">{l.label}</Link>)}
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Link href="/login"><Button variant="secondary" full>Sign in</Button></Link>
            <Link href="/signup"><Button full>Free trial</Button></Link>
          </div>
        </div>
      )}
    </header>
  )
}

export function MarketingFooter() {
  return (
    <footer className="border-t border-line bg-[#1c1917] text-stone-300">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-4">
        <div className="md:col-span-2">
          <Logo dark />
          <p className="mt-4 max-w-sm text-sm leading-relaxed text-stone-400">Point of sale, QR table ordering, self-ordering kiosk, kitchen display and reports — one web app for every restaurant screen.</p>
        </div>
        <div>
          <div className="mb-3 text-sm font-bold text-white">Product</div>
          <ul className="grid gap-2 text-sm">
            <li><Link href="/#features">POS & tables</Link></li>
            <li><Link href="/#channels">QR ordering & kiosk</Link></li>
            <li><Link href="/pricing">Plans & pricing</Link></li>
            <li><Link href="/pair">Pair a device</Link></li>
          </ul>
        </div>
        <div>
          <div className="mb-3 text-sm font-bold text-white">Account</div>
          <ul className="grid gap-2 text-sm">
            <li><Link href="/login">Restaurant sign in</Link></li>
            <li><Link href="/signup">Start 30-day free trial</Link></li>
            <li><Link href="/pricing#demo">Book a demo</Link></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10 py-5 text-center text-xs text-stone-500">© {new Date().getFullYear()} {BRAND.name} {BRAND.suffix}. All prices in MYR.</div>
    </footer>
  )
}
