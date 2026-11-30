'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import type { ComponentType, ReactNode } from 'react'
import { Lock, LogOut, Menu as MenuIcon, X } from 'lucide-react'
import { cx } from '@/lib/format'
import { ModeSwitch } from './theme'

export type NavItem = { href: string; label: string; icon: ComponentType<{ className?: string }>; locked?: boolean; badge?: ReactNode; exact?: boolean }
export type NavGroup = { title?: string; items: NavItem[] }

/** Sidebar layout shared by the Restaurant Admin and Super Admin portals (each brings its own theme). */
export function PortalShell({ brand, nav, user, onSignOut, banner, children, footer }: { brand: ReactNode; nav: NavGroup[]; user: { name: string; sub?: string }; onSignOut: () => void; banner?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  useEffect(() => setOpen(false), [pathname])
  const active = (item: NavItem) => (item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`))
  // Pick the most specific match so /admin/menu/options does not also light up /admin/menu.
  const all = nav.flatMap((g) => g.items)
  const best = all.filter(active).sort((a, b) => b.href.length - a.href.length)[0]

  const sidebar = (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-ink">
      <div className="flex h-16 shrink-0 items-center justify-between px-5">{brand}<button className="lg:hidden" onClick={() => setOpen(false)} aria-label="Close menu"><X className="size-5" /></button></div>
      <nav className="min-h-0 flex-1 overflow-y-auto px-3 pb-4 scroll-thin">
        {nav.map((g, i) => (
          <div key={i} className="mt-4 first:mt-1">
            {g.title && <div className="px-3 pb-1.5 text-[11px] font-bold uppercase tracking-[.14em] text-faint">{g.title}</div>}
            {g.items.map((item) => {
              const on = item === best
              return (
                <Link key={item.href} href={item.href} className={cx('group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition', on ? 'bg-primary-soft text-primary-deep' : 'hover:bg-surface-2 hover:text-ink')}>
                  <item.icon className={cx('size-[18px] shrink-0', on ? 'text-primary' : 'text-faint group-hover:text-ink')} />
                  <span className="flex-1 truncate">{item.label}</span>
                  {item.locked && <Lock className="size-3.5 text-faint" />}
                  {item.badge}
                </Link>
              )
            })}
          </div>
        ))}
      </nav>
      {footer}
      <div className="px-3 pb-3"><ModeSwitch /></div>
      <div className="flex items-center gap-3 border-t border-line px-4 py-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary font-bold text-on-primary">{user.name.charAt(0).toUpperCase()}</span>
        <div className="min-w-0 flex-1"><div className="truncate text-sm font-bold text-ink">{user.name}</div>{user.sub && <div className="truncate text-xs text-muted">{user.sub}</div>}</div>
        <button onClick={onSignOut} className="grid size-9 place-items-center rounded-xl text-muted hover:bg-surface-2 hover:text-danger" aria-label="Sign out" title="Sign out"><LogOut className="size-4" /></button>
      </div>
    </div>
  )

  return (
    <div className="min-h-dvh">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-line lg:block">{sidebar}</aside>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <aside className="animate-pop absolute inset-y-0 left-0 w-72 border-r border-line shadow-2xl">{sidebar}</aside>
        </div>
      )}
      <div className="lg:pl-64">
        {banner}
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-line bg-bg/85 px-4 backdrop-blur lg:hidden">
          <button onClick={() => setOpen(true)} aria-label="Open menu" className="grid size-10 place-items-center rounded-xl hover:bg-surface-2"><MenuIcon className="size-5" /></button>
          {brand}
        </header>
        <main className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</main>
      </div>
    </div>
  )
}
