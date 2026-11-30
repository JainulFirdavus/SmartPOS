import type { ReactNode } from 'react'
import { Logo } from './marketing'

export function AuthShell({ title, subtitle, children, aside }: { title: string; subtitle?: ReactNode; children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="grid min-h-dvh bg-white lg:grid-cols-[1.1fr_1fr]">
      <div className="flex flex-col px-5 py-6 sm:px-10">
        <Logo />
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10">
          <h1 className="font-display text-3xl font-extrabold tracking-tight">{title}</h1>
          {subtitle && <p className="mt-2 text-muted">{subtitle}</p>}
          <div className="mt-8">{children}</div>
        </div>
      </div>
      <div className="relative hidden overflow-hidden bg-gradient-to-br from-orange-500 via-orange-500 to-orange-700 p-12 text-white lg:flex lg:flex-col lg:justify-end">
        <div className="absolute -right-24 -top-24 size-96 rounded-full bg-white/10" />
        <div className="absolute right-20 top-40 size-40 rounded-full bg-white/10" />
        {aside ?? (
          <div className="relative">
            <div className="text-5xl">🍛 🧋 🫓</div>
            <h2 className="mt-6 font-display text-4xl font-extrabold leading-tight">Every order, every screen, in sync.</h2>
            <p className="mt-4 max-w-md text-orange-100">POS, QR ordering, kiosk and kitchen display working together — on the devices you already have.</p>
          </div>
        )}
      </div>
    </div>
  )
}
