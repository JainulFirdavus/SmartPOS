'use client'

import { useState } from 'react'
import { Plus, Search } from 'lucide-react'
import { ROLE_LABELS, type Role } from '@rp/common/features'
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Select, Spinner, Table, Toggle, useUI } from '@/components/ui'
import { api } from '@/lib/api'
import { useData } from '@/lib/hooks'
import { ago } from '@/lib/format'
import { useSuper } from '../session'

export default function SuperUsers() {
  const { token } = useSuper()
  const { toast } = useUI()
  const [q, setQ] = useState('')
  const [role, setRole] = useState('')
  const { data, reload } = useData<any[]>(`/identity/super/users?q=${encodeURIComponent(q)}&role=${role}`, token)
  const [adding, setAdding] = useState(false)
  const [f, setF] = useState({ name: '', email: '', password: '' })
  return (
    <>
      <PageHeader title="All users" subtitle="Every person who can sign in, across all restaurants, plus platform super admins." actions={<Button icon={<Plus className="size-4" />} onClick={() => setAdding(true)}>Super admin</Button>} />
      <Card padded={false}>
        <div className="flex flex-wrap gap-3 border-b border-line p-4">
          <div className="relative w-full sm:w-72"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" /><Input className="pl-9" placeholder="Name or email" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <Select className="w-48" value={role} onChange={(e) => setRole(e.target.value)}><option value="">All roles</option>{(Object.keys(ROLE_LABELS) as Role[]).map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</Select>
        </div>
        {!data ? <Spinner /> : <Table head={['User', 'Role', 'Restaurant', 'Last login', 'Active']}>
          {data.map((u) => <tr key={u.id}><td><div className="font-semibold">{u.name}</div><div className="text-xs text-muted">{u.email ?? '—'}</div></td><td><Badge tone={u.role === 'super_admin' ? 'primary' : 'neutral'}>{ROLE_LABELS[u.role as Role]}</Badge></td><td>{u.merchantName ?? '—'}</td><td className="text-muted">{u.lastLoginAt ? ago(u.lastLoginAt) : 'never'}</td><td><Toggle checked={u.isActive} onChange={async (v) => { try { await api(`/identity/super/users/${u.id}`, { method: 'PATCH', body: { isActive: v }, token }); void reload() } catch (e) { toast((e as Error).message, 'error') } }} /></td></tr>)}
        </Table>}
      </Card>
      <Modal open={adding} onClose={() => setAdding(false)} size="sm" title="New super admin" subtitle="Full access to every restaurant and the platform settings." footer={<Button onClick={async () => { try { await api('/identity/super/admins', { body: f, token }); toast('Super admin created'); setAdding(false); void reload() } catch (e) { toast((e as Error).message, 'error') } }}>Create</Button>}>
        <div className="grid gap-4"><Field label="Name"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field><Field label="Email"><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field><Field label="Password"><Input type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field></div>
      </Modal>
    </>
  )
}
