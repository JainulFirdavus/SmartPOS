'use client'

import { createContext, forwardRef, useCallback, useContext, useEffect, useRef, useState } from 'react'
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { AlertTriangle, CheckCircle2, Info, Loader2, Lock, X, XCircle } from 'lucide-react'
import { cx } from '@/lib/format'

/* ---------------- Buttons ---------------- */

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success' | 'soft'
type Size = 'xs' | 'sm' | 'md' | 'lg' | 'xl'
const VARIANT: Record<Variant, string> = {
  primary: 'bg-primary text-on-primary hover:bg-primary-deep shadow-[0_8px_20px_-10px_var(--primary)]',
  secondary: 'bg-surface text-ink border border-line hover:bg-surface-2',
  ghost: 'text-ink hover:bg-surface-2',
  danger: 'bg-danger text-white hover:opacity-90',
  success: 'bg-success text-white hover:opacity-90',
  soft: 'bg-primary-soft text-primary-deep hover:brightness-95',
}
const SIZE: Record<Size, string> = {
  xs: 'h-7 px-2.5 text-xs gap-1 rounded-lg',
  sm: 'h-9 px-3 text-sm gap-1.5 rounded-xl',
  md: 'h-11 px-4 text-sm gap-2 rounded-xl',
  lg: 'h-13 px-5 text-base gap-2 rounded-2xl',
  xl: 'h-16 px-6 text-lg gap-3 rounded-2xl',
}

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; loading?: boolean; icon?: ReactNode; full?: boolean }

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button({ variant = 'primary', size = 'md', loading, icon, full, className, children, disabled, type = 'button', ...rest }, ref) {
  return (
    <button ref={ref} type={type} disabled={disabled || loading} className={cx('inline-flex items-center justify-center font-semibold whitespace-nowrap transition active:scale-[.97] disabled:pointer-events-none disabled:opacity-50 cursor-pointer select-none', VARIANT[variant], SIZE[size], full && 'w-full', className)} {...rest}>
      {loading ? <Loader2 className="size-4 animate-spin" /> : icon}
      {children}
    </button>
  )
})

export function IconButton({ label, className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button type="button" aria-label={label} title={label} className={cx('inline-grid size-9 place-items-center rounded-xl text-muted transition hover:bg-surface-2 hover:text-ink active:scale-95 cursor-pointer', className)} {...rest}>
      {children}
    </button>
  )
}

/* ---------------- Layout pieces ---------------- */

export function Card({ className, children, padded = true }: { className?: string; children: ReactNode; padded?: boolean }) {
  return <section className={cx('rounded-[var(--radius-card)] border border-line bg-surface shadow-card', padded && 'p-5', className)}>{children}</section>
}

export function CardHeader({ title, subtitle, action, icon }: { title: ReactNode; subtitle?: ReactNode; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="mb-4 flex items-start justify-between gap-3">
      <div className="flex min-w-0 items-start gap-3">
        {icon && <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary-deep">{icon}</span>}
        <div className="min-w-0">
          <h3 className="font-display text-base font-bold">{title}</h3>
          {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
        </div>
      </div>
      {action}
    </div>
  )
}

export function PageHeader({ title, subtitle, actions, eyebrow }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <div className="mb-1 text-xs font-bold uppercase tracking-[.14em] text-primary">{eyebrow}</div>}
        <h1 className="font-display text-2xl font-extrabold tracking-tight sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 max-w-2xl text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

export function Stat({ label, value, hint, icon, tone = 'primary' }: { label: string; value: ReactNode; hint?: ReactNode; icon?: ReactNode; tone?: 'primary' | 'success' | 'warning' | 'danger' | 'info' }) {
  const toneCls = { primary: 'bg-primary-soft text-primary-deep', success: 'bg-success-soft text-success', warning: 'bg-warning-soft text-warning', danger: 'bg-danger-soft text-danger', info: 'bg-info-soft text-info' }[tone]
  return (
    <Card className="flex items-start gap-4">
      {icon && <span className={cx('grid size-11 shrink-0 place-items-center rounded-2xl', toneCls)}>{icon}</span>}
      <div className="min-w-0">
        <div className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</div>
        <div className="mt-1 font-display text-2xl font-extrabold tabular">{value}</div>
        {hint && <div className="mt-0.5 text-xs text-muted">{hint}</div>}
      </div>
    </Card>
  )
}

export function EmptyState({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-14 text-center">
      {icon && <div className="grid size-14 place-items-center rounded-2xl bg-surface-2 text-muted">{icon}</div>}
      <div className="font-display text-lg font-bold">{title}</div>
      {children && <p className="max-w-sm text-sm text-muted">{children}</p>}
      {action}
    </div>
  )
}

export function Spinner({ className, label }: { className?: string; label?: string }) {
  return <div className={cx('flex items-center justify-center gap-2 py-10 text-muted', className)}><Loader2 className="size-5 animate-spin" />{label && <span className="text-sm">{label}</span>}</div>
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx('animate-pulse rounded-xl bg-surface-2', className)} />
}

type Tone = 'neutral' | 'primary' | 'success' | 'warning' | 'danger' | 'info'
export function Badge({ tone = 'neutral', children, className, dot }: { tone?: Tone; children: ReactNode; className?: string; dot?: boolean }) {
  const t = { neutral: 'bg-surface-2 text-muted', primary: 'bg-primary-soft text-primary-deep', success: 'bg-success-soft text-success', warning: 'bg-warning-soft text-warning', danger: 'bg-danger-soft text-danger', info: 'bg-info-soft text-info' }[tone]
  return <span className={cx('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold', t, className)}>{dot && <span className="size-1.5 rounded-full bg-current" />}{children}</span>
}

/* ---------------- Form controls ---------------- */

const control = 'w-full rounded-xl border border-line bg-surface px-3.5 text-sm text-ink outline-none transition placeholder:text-faint focus:border-primary focus:ring-4 focus:ring-primary/15 disabled:opacity-60'

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} className={cx(control, 'h-11', className)} {...rest} />
})
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...rest }, ref) {
  return <textarea ref={ref} className={cx(control, 'min-h-24 py-3', className)} {...rest} />
})
export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={cx(control, 'h-11 cursor-pointer appearance-none bg-[length:16px] bg-[right_12px_center] bg-no-repeat pr-9', className)} style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%2378716c' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")" }} {...rest}>{children}</select>
}

export function Field({ label, hint, error, children, className }: { label: ReactNode; hint?: ReactNode; error?: string | null; children: ReactNode; className?: string }) {
  return (
    <label className={cx('grid gap-1.5', className)}>
      <span className="text-sm font-semibold">{label}</span>
      {children}
      {error ? <span className="text-xs font-medium text-danger">{error}</span> : hint ? <span className="text-xs text-muted">{hint}</span> : null}
    </label>
  )
}

export function Toggle({ checked, onChange, label, description, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; description?: ReactNode; disabled?: boolean }) {
  return (
    <label className={cx('flex cursor-pointer items-start justify-between gap-4', disabled && 'cursor-not-allowed opacity-60')}>
      {(label || description) && <span className="min-w-0"><span className="block text-sm font-semibold">{label}</span>{description && <span className="mt-0.5 block text-xs text-muted">{description}</span>}</span>}
      <button type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)} className={cx('relative h-7 w-12 shrink-0 rounded-full transition', checked ? 'bg-primary' : 'bg-line')}>
        <span className={cx('absolute top-1 size-5 rounded-full bg-white shadow transition-all', checked ? 'left-6' : 'left-1')} />
      </button>
    </label>
  )
}

export function Segmented<T extends string>({ value, onChange, options, size = 'md', className }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  return (
    <div className={cx('inline-flex rounded-2xl bg-surface-2 p-1', className)} role="radiogroup">
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)} className={cx('flex-1 rounded-xl font-semibold transition whitespace-nowrap cursor-pointer', size === 'sm' ? 'h-8 px-3 text-xs' : size === 'lg' ? 'h-12 px-5 text-base' : 'h-9 px-4 text-sm', value === o.value ? 'bg-surface text-ink shadow-card' : 'text-muted hover:text-ink')}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Tabs<T extends string>({ value, onChange, tabs }: { value: T; onChange: (v: T) => void; tabs: { value: T; label: ReactNode; count?: number }[] }) {
  return (
    <div className="mb-5 flex gap-1 overflow-x-auto border-b border-line scrollbar-none">
      {tabs.map((t) => (
        <button key={t.value} type="button" onClick={() => onChange(t.value)} className={cx('-mb-px flex items-center gap-2 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-semibold transition cursor-pointer', value === t.value ? 'border-primary text-primary' : 'border-transparent text-muted hover:text-ink')}>
          {t.label}
          {t.count !== undefined && <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs text-muted">{t.count}</span>}
        </button>
      ))}
    </div>
  )
}

/* ---------------- Table ---------------- */

export function Table({ head, children, className }: { head: ReactNode[]; children: ReactNode; className?: string }) {
  return (
    <div className={cx('overflow-x-auto scroll-thin', className)}>
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr>{head.map((h, i) => <th key={i} className="whitespace-nowrap border-b border-line px-4 py-3 text-left text-xs font-bold uppercase tracking-wide text-muted">{h}</th>)}</tr>
        </thead>
        <tbody className="[&>tr]:border-b [&>tr]:border-line [&>tr:last-child]:border-0 [&>tr:hover]:bg-surface-2/60 [&_td]:px-4 [&_td]:py-3">{children}</tbody>
      </table>
    </div>
  )
}

/* ---------------- Modal ---------------- */

export function Modal({ open, onClose, title, subtitle, children, footer, size = 'md' }: { open: boolean; onClose: () => void; title?: ReactNode; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode; size?: 'sm' | 'md' | 'lg' | 'xl' | 'full' }) {
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [open, onClose])
  if (!open || !mounted) return null
  const width = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-4xl', full: 'max-w-6xl' }[size]
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-[2px]" onClick={onClose} />
      <div className={cx('animate-pop relative flex max-h-[92vh] w-full flex-col rounded-t-3xl border border-line bg-surface text-ink shadow-2xl sm:rounded-3xl', width)}>
        {(title || subtitle) && (
          <div className="flex items-start justify-between gap-4 border-b border-line px-6 py-4">
            <div>
              {title && <h2 className="font-display text-lg font-bold">{title}</h2>}
              {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
            </div>
            <IconButton label="Close" onClick={onClose}><X className="size-5" /></IconButton>
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5 scroll-thin">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-line px-6 py-4">{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}

/* ---------------- Toasts & confirm ---------------- */

type ToastItem = { id: number; kind: 'success' | 'error' | 'info' | 'warning'; text: string }
type ConfirmOpts = { title: string; message?: ReactNode; confirmLabel?: string; danger?: boolean }
const ToastCtx = createContext<{ toast: (text: string, kind?: ToastItem['kind']) => void; confirm: (o: ConfirmOpts) => Promise<boolean> }>({ toast: () => {}, confirm: async () => false })

export function UIProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])
  const [ask, setAsk] = useState<(ConfirmOpts & { resolve: (v: boolean) => void }) | null>(null)
  const seq = useRef(0)
  const toast = useCallback((text: string, kind: ToastItem['kind'] = 'success') => {
    const id = ++seq.current
    setItems((list) => [...list.slice(-3), { id, kind, text }])
    setTimeout(() => setItems((list) => list.filter((t) => t.id !== id)), kind === 'error' ? 6000 : 3500)
  }, [])
  const confirm = useCallback((o: ConfirmOpts) => new Promise<boolean>((resolve) => setAsk({ ...o, resolve })), [])
  const icon = { success: <CheckCircle2 className="size-5 text-success" />, error: <XCircle className="size-5 text-danger" />, info: <Info className="size-5 text-info" />, warning: <AlertTriangle className="size-5 text-warning" /> }
  return (
    <ToastCtx.Provider value={{ toast, confirm }}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 top-3 z-[60] flex flex-col items-center gap-2 px-3">
        {items.map((t) => (
          <div key={t.id} className="animate-pop pointer-events-auto flex max-w-md items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3 text-sm font-medium text-ink shadow-xl">
            {icon[t.kind]}
            <span>{t.text}</span>
          </div>
        ))}
      </div>
      <Modal open={!!ask} onClose={() => { ask?.resolve(false); setAsk(null) }} title={ask?.title} size="sm" footer={<>
        <Button variant="secondary" onClick={() => { ask?.resolve(false); setAsk(null) }}>Cancel</Button>
        <Button variant={ask?.danger ? 'danger' : 'primary'} onClick={() => { ask?.resolve(true); setAsk(null) }}>{ask?.confirmLabel ?? 'Confirm'}</Button>
      </>}>
        <div className="text-sm text-muted">{ask?.message}</div>
      </Modal>
    </ToastCtx.Provider>
  )
}

export const useUI = () => useContext(ToastCtx)

/* ---------------- Plan gating ---------------- */

export function UpgradeNotice({ feature, message, href = '/admin/billing' }: { feature: string; message?: string; href?: string }) {
  return (
    <Card className="flex flex-col items-center gap-3 py-12 text-center">
      <span className="grid size-14 place-items-center rounded-2xl bg-primary-soft text-primary-deep"><Lock className="size-6" /></span>
      <div className="font-display text-lg font-bold">{feature} is not in your plan</div>
      <p className="max-w-md text-sm text-muted">{message ?? 'Upgrade your plan or add the add-on to unlock it. Your data stays safe in the meantime.'}</p>
      <Link href={href}><Button>See plans & upgrade</Button></Link>
    </Card>
  )
}
