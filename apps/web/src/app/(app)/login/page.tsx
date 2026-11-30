'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { AuthShell } from '@/components/auth-shell'
import { Button, Field, Input } from '@/components/ui'
import { api, claimsOf, getToken, setToken } from '@/lib/api'

export default function LoginPage() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const c = claimsOf(getToken('user'))
    if (c) router.replace(c.role === 'super_admin' ? '/super' : '/admin')
  }, [router])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const r = await api<{ token: string; user: { role: string } }>('/identity/auth/login', { body: { email, password } })
      if (!['super_admin', 'owner', 'manager'].includes(r.user.role)) throw new Error('This account signs in with a PIN on a POS or kitchen screen.')
      setToken('user', r.token)
      setToken('support', null)
      router.push(r.user.role === 'super_admin' ? '/super' : '/admin')
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <AuthShell title="Welcome back" subtitle="Sign in to your restaurant admin portal.">
      <form onSubmit={submit} className="grid gap-4">
        <Field label="Email"><Input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoFocus /></Field>
        <Field label="Password"><Input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        {error && <div className="rounded-xl bg-danger-soft px-4 py-3 text-sm font-medium text-danger">{error}</div>}
        <Button type="submit" size="lg" loading={busy}>Sign in</Button>
      </form>
      <div className="mt-8 grid gap-3 text-sm text-muted">
        <p>New restaurant? <Link href="/signup" className="font-bold text-primary">Start a 30-day free trial</Link></p>
        <p>Setting up a POS, kiosk or kitchen screen? <Link href="/pair" className="font-bold text-primary">Pair this device</Link></p>
      </div>
    </AuthShell>
  )
}
