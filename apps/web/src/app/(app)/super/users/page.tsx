'use client'

import Link from 'next/link'
import { useState } from 'react'
import { KeyRound, Plus, Search } from 'lucide-react'
import { Button, Card, Field, Input, Modal, PageHeader, Spinner, Table, Toggle, useUI } from '@/components/ui'
import { api } from '@/lib/api'
import { useData } from '@/lib/hooks'
import { ago } from '@/lib/format'
import { useSuper } from '../session'

/** Platform staff only. Restaurant users live under Restaurants → (restaurant) → Users. */
export default function SuperAdmins() {
  const { token } = useSuper()
  const { toast } = useUI()
  const [q, setQ] = useState('')
  const { data, reload } = useData<any[]>(`/identity/super/users?q=${encodeURIComponent(q)}&role=super_admin`, token)
  const [adding, setAdding] = useState(false)
  const [reset, setReset] = useState<{ id: string; name: string } | null>(null)
  const [pw, setPw] = useState('')
  const [f, setF] = useState({ name: '', email: '', password: '' })
  const patch = async (id: string, body: Record<string, unknown>, done?: string) => {
    try {
      await api(`/identity/super/users/${id}`, { method: 'PATCH', body, token })
      if (done) toast(done)
      void reload()
      return true
    } catch (e) {
      toast((e as Error).message, 'error')
      return false
    }
  }
  return (
    <>
      <PageHeader title="Super admins" subtitle={<>People who run the platform. Restaurant owners and staff are managed per restaurant under <Link href="/super/merchants" className="font-semibold text-primary hover:underline">Restaurants</Link>.</>}
        actions={<Button icon={<Plus className="size-4" />} onClick={() => setAdding(true)}>Super admin</Button>} />
      <Card padded={false}>
        <div className="flex flex-wrap gap-3 border-b border-line p-4">
          <div className="relative w-full sm:w-72"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" /><Input className="pl-9" placeholder="Name or email" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        </div>
        {!data ? <Spinner /> : <Table head={['Name', 'Last login', 'Active', '']}>
          {data.map((u) => <tr key={u.id}>
            <td><div className="font-semibold">{u.name}</div><div className="text-xs text-muted">{u.email ?? '—'}</div></td>
            <td className="text-muted">{u.lastLoginAt ? ago(u.lastLoginAt) : 'never'}</td>
            <td><Toggle checked={u.isActive} onChange={(v) => void patch(u.id, { isActive: v })} /></td>
            <td className="text-right"><Button size="xs" variant="ghost" icon={<KeyRound className="size-3.5" />} onClick={() => { setPw(''); setReset({ id: u.id, name: u.name }) }}>Reset password</Button></td>
          </tr>)}
        </Table>}
      </Card>
      <Modal open={adding} onClose={() => setAdding(false)} size="sm" title="New super admin" subtitle="Full access to every restaurant and the platform settings." footer={<Button onClick={async () => { try { await api('/identity/super/admins', { body: f, token }); toast('Super admin created'); setAdding(false); setF({ name: '', email: '', password: '' }); void reload() } catch (e) { toast((e as Error).message, 'error') } }}>Create</Button>}>
        <div className="grid gap-4"><Field label="Name"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field><Field label="Email"><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field><Field label="Password"><Input type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field></div>
      </Modal>
      <Modal open={!!reset} onClose={() => setReset(null)} size="sm" title={`New password for ${reset?.name ?? ''}`} footer={<Button disabled={pw.length < 8} onClick={async () => { if (reset && (await patch(reset.id, { password: pw }, 'Password changed'))) setReset(null) }}>Save</Button>}>
        <Field label="New password" hint="At least 8 characters"><Input value={pw} onChange={(e) => setPw(e.target.value)} autoFocus /></Field>
      </Modal>
    </>
  )
}
