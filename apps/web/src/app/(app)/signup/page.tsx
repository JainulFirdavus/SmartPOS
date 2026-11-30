'use client'

import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useState } from 'react'
import { AuthShell } from '@/components/auth-shell'
import { Button, Field, Input } from '@/components/ui'
import { api, setToken } from '@/lib/api'

function SignupForm() {
  const router = useRouter()
  const params = useSearchParams()
  const [form, setForm] = useState({ restaurantName: '', ownerName: '', email: '', phone: '', password: '' })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }))

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const r = await api<{ token: string }>('/identity/auth/signup', { body: { ...form, planCode: params.get('plan') || 'premium', cycle: params.get('cycle') || 'monthly' } })
      setToken('user', r.token)
      router.push('/admin?welcome=1')
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <Field label="Restaurant name"><Input required value={form.restaurantName} onChange={set('restaurantName')} placeholder="e.g. Kopitiam Heritage" autoFocus /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Your name"><Input required value={form.ownerName} onChange={set('ownerName')} autoComplete="name" /></Field>
        <Field label="Phone"><Input type="tel" value={form.phone} onChange={set('phone')} autoComplete="tel" /></Field>
      </div>
      <Field label="Email"><Input type="email" required value={form.email} onChange={set('email')} autoComplete="email" /></Field>
      <Field label="Password" hint="At least 8 characters"><Input type="password" required minLength={8} value={form.password} onChange={set('password')} autoComplete="new-password" /></Field>
      {error && <div className="rounded-xl bg-danger-soft px-4 py-3 text-sm font-medium text-danger">{error}</div>}
      <Button type="submit" size="lg" loading={busy}>Create my restaurant</Button>
      <p className="text-center text-xs text-muted">30 days free with every Premium feature. No card needed.</p>
      <p className="text-center text-sm text-muted">Already have an account? <Link href="/login" className="font-bold text-primary">Sign in</Link></p>
    </form>
  )
}

export default function SignupPage() {
  return (
    <AuthShell title="Start your free trial" subtitle="Your POS, QR menu and kiosk ready in minutes.">
      <Suspense><SignupForm /></Suspense>
    </AuthShell>
  )
}
