'use client'

import { useState } from 'react'
import { KeyRound, Pencil, Plus, Trash2, Users } from 'lucide-react'
import { ROLE_LABELS, type Role } from '@rp/common/features'
import { Badge, Button, Card, EmptyState, Field, IconButton, Input, Modal, Select, Spinner, Table, Toggle, useUI } from '@/components/ui'
import { api } from '@/lib/api'
import { useData } from '@/lib/hooks'
import { ago } from '@/lib/format'

type User = { id: string; name: string; email: string | null; phone: string | null; role: Role; color: string; isActive: boolean; hasPin: boolean; hasPassword: boolean; outletId: string | null; lastLoginAt: string | null }
type Outlet = { id: string; name: string }

const ROLES: Role[] = ['owner', 'manager', 'cashier', 'waiter', 'kitchen']

/** Super admin → Restaurants → (restaurant) → Users: everyone who can sign in to this restaurant. */
export function MerchantUsers({ merchantId, outlets, token, onChanged }: { merchantId: string; outlets: Outlet[]; token: string; onChanged: () => void }) {
  const { confirm, toast } = useUI()
  const base = `/identity/super/merchants/${merchantId}/users`
  const { data, loading, reload } = useData<User[]>(base, token)
  const [edit, setEdit] = useState<Partial<User> | null>(null)
  const [q, setQ] = useState('')
  const [role, setRole] = useState('')
  const refresh = () => { void reload(); onChanged() }
  const rows = (data ?? []).filter((u) => (!role || u.role === role) && (!q || `${u.name} ${u.email ?? ''} ${u.phone ?? ''}`.toLowerCase().includes(q.toLowerCase())))

  const patch = async (u: User, body: Record<string, unknown>) => {
    try {
      await api(`${base}/${u.id}`, { method: 'PUT', body, token })
      refresh()
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }

  return (
    <Card padded={false}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4">
        <div className="flex flex-wrap gap-3">
          <Input className="w-full sm:w-64" placeholder="Search name, email or phone" value={q} onChange={(e) => setQ(e.target.value)} />
          <Select className="w-40" value={role} onChange={(e) => setRole(e.target.value)}><option value="">All roles</option>{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</Select>
        </div>
        <Button icon={<Plus className="size-4" />} onClick={() => setEdit({ role: 'cashier', isActive: true, color: '#10b981' })}>User</Button>
      </div>
      {loading && !data ? <Spinner /> : rows.length ? (
        <Table head={['User', 'Role', 'Sign-in', 'Outlet', 'Last login', 'Active', '']}>
          {rows.map((u) => (
            <tr key={u.id} className={u.isActive ? '' : 'opacity-50'}>
              <td><div className="flex items-center gap-3"><span className="grid size-9 place-items-center rounded-full font-bold text-white" style={{ background: u.color }}>{u.name.charAt(0)}</span><div><div className="font-semibold">{u.name}</div><div className="text-xs text-muted">{u.email ?? u.phone ?? '—'}</div></div></div></td>
              <td><Badge tone={u.role === 'owner' ? 'primary' : u.role === 'manager' ? 'info' : 'neutral'}>{ROLE_LABELS[u.role]}</Badge></td>
              <td className="text-sm"><div className="flex gap-1.5">{u.hasPin && <Badge tone="success"><KeyRound className="size-3" />PIN</Badge>}{u.hasPassword && <Badge>Password</Badge>}</div></td>
              <td className="text-sm">{outlets.find((o) => o.id === u.outletId)?.name ?? 'All outlets'}</td>
              <td className="text-sm text-muted">{u.lastLoginAt ? ago(u.lastLoginAt) : 'never'}</td>
              <td><Toggle checked={u.isActive} onChange={(v) => void patch(u, { isActive: v })} /></td>
              <td className="whitespace-nowrap text-right">
                <IconButton label="Edit" onClick={() => setEdit(u)}><Pencil className="size-4" /></IconButton>
                {u.role !== 'owner' && <IconButton label="Delete" onClick={async () => {
                  if (!(await confirm({ title: `Delete ${u.name}?`, message: 'They can no longer sign in. Past sales keep their name.', danger: true, confirmLabel: 'Delete' }))) return
                  try { await api(`${base}/${u.id}`, { method: 'DELETE', token }); toast(`${u.name} deleted`); refresh() } catch (e) { toast((e as Error).message, 'error') }
                }}><Trash2 className="size-4" /></IconButton>}
              </td>
            </tr>
          ))}
        </Table>
      ) : <EmptyState icon={<Users className="size-6" />} title={data?.length ? 'No users match' : 'No users yet'} />}
      {edit && <UserModal user={edit} base={base} outlets={outlets} token={token} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); refresh() }} />}
    </Card>
  )
}

function UserModal({ user, base, outlets, token, onClose, onSaved }: { user: Partial<User>; base: string; outlets: Outlet[]; token: string; onClose: () => void; onSaved: () => void }) {
  const { toast } = useUI()
  const [f, setF] = useState({ name: user.name ?? '', email: user.email ?? '', phone: user.phone ?? '', role: user.role ?? 'cashier', outletId: user.outletId ?? '', color: user.color ?? '#10b981', isActive: user.isActive ?? true, pin: '', password: '' })
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    try {
      const body: Record<string, unknown> = { name: f.name, role: f.role, color: f.color, outletId: f.outletId || null, isActive: f.isActive, phone: f.phone || undefined }
      if (f.email) body.email = f.email
      if (f.pin) body.pin = f.pin
      if (f.password) body.password = f.password
      await api(user.id ? `${base}/${user.id}` : base, { method: user.id ? 'PUT' : 'POST', body, token })
      toast(user.id ? 'Saved' : `${f.name} added`)
      onSaved()
    } catch (e) {
      toast((e as Error).message, 'error')
      setBusy(false)
    }
  }
  return (
    <Modal open onClose={onClose} size="lg" title={user.id ? `Edit ${user.name}` : 'New user'} subtitle="Owners and managers sign in to the admin portal with email + password. Everyone else uses a PIN on the POS or kitchen screen."
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save} disabled={!f.name.trim()}>Save</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name"><Input value={f.name} autoFocus onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Role"><Select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })}>{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</Select></Field>
        <Field label="Email" hint="Needed to sign in with a password"><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label="Password" hint={user.hasPassword ? 'Leave empty to keep it' : 'At least 8 characters'}><Input value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
        <Field label="POS PIN" hint={user.hasPin ? 'Leave empty to keep the current PIN' : '4–6 digits, used on POS and kitchen screens'}><Input inputMode="numeric" maxLength={6} value={f.pin} onChange={(e) => setF({ ...f, pin: e.target.value.replace(/\D/g, '') })} placeholder={user.hasPin ? '••••' : ''} /></Field>
        <Field label="Outlet"><Select value={f.outletId} onChange={(e) => setF({ ...f, outletId: e.target.value })}><option value="">All outlets</option>{outlets.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</Select></Field>
        <Field label="Phone"><Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
        <Field label="Colour"><input type="color" value={f.color} onChange={(e) => setF({ ...f, color: e.target.value })} className="h-11 w-full cursor-pointer rounded-xl border border-line bg-surface p-1" /></Field>
        <div className="sm:col-span-2"><Toggle checked={f.isActive} onChange={(v) => setF({ ...f, isActive: v })} label="Can sign in" /></div>
      </div>
    </Modal>
  )
}
