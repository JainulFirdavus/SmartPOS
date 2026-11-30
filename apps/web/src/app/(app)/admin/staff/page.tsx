'use client'

import { useState } from 'react'
import { KeyRound, Pencil, Plus, Trash2, Users } from 'lucide-react'
import { ROLE_LABELS, type Role } from '@rp/common/features'
import { Badge, Button, Card, EmptyState, Field, IconButton, Input, Modal, PageHeader, Select, Spinner, Table, Toggle, useUI } from '@/components/ui'
import { api } from '@/lib/api'
import { useData } from '@/lib/hooks'
import { ago } from '@/lib/format'
import { useAdmin } from '../session'

type Staff = { id: string; name: string; email: string | null; phone: string | null; role: Role; color: string; isActive: boolean; hasPin: boolean; hasPassword: boolean; outletId: string | null; lastLoginAt: string | null }

const ROLE_HELP: Record<string, string> = {
  owner: 'Everything, including billing and other owners',
  manager: 'Admin portal and POS: menu, reports, voids, staff',
  cashier: 'POS: take orders, accept QR orders, take payment',
  waiter: 'POS & mobile POS: take orders, no payments or voids',
  kitchen: 'Kitchen display: see and bump tickets',
}

export default function StaffPage() {
  const { token, ent, me } = useAdmin()
  const { confirm, toast } = useUI()
  const { data, loading, reload } = useData<Staff[]>('/identity/staff', token)
  const [edit, setEdit] = useState<Partial<Staff> | null>(null)
  const active = data?.filter((s) => s.isActive).length ?? 0
  return (
    <>
      <PageHeader title="Staff & roles" subtitle={`Everyone who uses the POS, kitchen display or this admin portal. ${active} of ${ent.limits.staff === -1 ? 'unlimited' : ent.limits.staff} accounts used.`}
        actions={<Button icon={<Plus className="size-4" />} onClick={() => setEdit({ role: 'cashier', isActive: true, color: '#10b981' })}>Staff member</Button>} />
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {Object.entries(ROLE_HELP).map(([r, h]) => <Card key={r} className="!p-4"><div className="font-bold">{ROLE_LABELS[r as Role]}</div><div className="mt-1 text-xs text-muted">{h}</div></Card>)}
      </div>
      <Card padded={false}>
        {loading && !data ? <Spinner /> : data?.length ? (
          <Table head={['Name', 'Role', 'Sign-in', 'Outlet', 'Last active', '']}>
            {data.map((s) => (
              <tr key={s.id} className={s.isActive ? '' : 'opacity-50'}>
                <td><div className="flex items-center gap-3"><span className="grid size-9 place-items-center rounded-full font-bold text-white" style={{ background: s.color }}>{s.name.charAt(0)}</span><div><div className="font-semibold">{s.name}</div><div className="text-xs text-muted">{s.email ?? s.phone ?? '—'}</div></div></div></td>
                <td><Badge tone={s.role === 'owner' ? 'primary' : s.role === 'manager' ? 'info' : 'neutral'}>{ROLE_LABELS[s.role]}</Badge></td>
                <td className="text-sm"><div className="flex gap-1.5">{s.hasPin && <Badge tone="success"><KeyRound className="size-3" />PIN</Badge>}{s.hasPassword && <Badge>Password</Badge>}</div></td>
                <td className="text-sm">{me.outlets.find((o) => o.id === s.outletId)?.name ?? 'All outlets'}</td>
                <td className="text-sm text-muted">{s.lastLoginAt ? ago(s.lastLoginAt) : 'never'}</td>
                <td className="text-right whitespace-nowrap">
                  <IconButton label="Edit" onClick={() => setEdit(s)}><Pencil className="size-4" /></IconButton>
                  {s.role !== 'owner' && <IconButton label="Delete" onClick={async () => { if (await confirm({ title: `Delete ${s.name}?`, message: 'They can no longer sign in. Past sales keep their name.', danger: true, confirmLabel: 'Delete' })) { try { await api(`/identity/staff/${s.id}`, { method: 'DELETE', token }); void reload() } catch (e) { toast((e as Error).message, 'error') } } }}><Trash2 className="size-4" /></IconButton>}
                </td>
              </tr>
            ))}
          </Table>
        ) : <EmptyState icon={<Users className="size-6" />} title="No staff yet" />}
      </Card>
      {edit && <StaffModal staff={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); void reload() }} />}
    </>
  )
}

function StaffModal({ staff, onClose, onSaved }: { staff: Partial<Staff>; onClose: () => void; onSaved: () => void }) {
  const { token, me } = useAdmin()
  const { toast } = useUI()
  const [f, setF] = useState({ name: staff.name ?? '', email: staff.email ?? '', phone: staff.phone ?? '', role: staff.role ?? 'cashier', outletId: staff.outletId ?? '', color: staff.color ?? '#10b981', isActive: staff.isActive ?? true, pin: '', password: '' })
  const [busy, setBusy] = useState(false)
  const needsPassword = f.role === 'owner' || f.role === 'manager'
  const save = async () => {
    setBusy(true)
    try {
      const body: Record<string, unknown> = { name: f.name, role: f.role, color: f.color, outletId: f.outletId || null, isActive: f.isActive, phone: f.phone || undefined }
      if (f.email) body.email = f.email
      if (f.pin) body.pin = f.pin
      if (f.password) body.password = f.password
      await api(staff.id ? `/identity/staff/${staff.id}` : '/identity/staff', { method: staff.id ? 'PUT' : 'POST', body, token })
      toast(staff.id ? 'Saved' : `${f.name} added`)
      onSaved()
    } catch (e) {
      toast((e as Error).message, 'error')
      setBusy(false)
    }
  }
  return (
    <Modal open onClose={onClose} size="lg" title={staff.id ? `Edit ${staff.name}` : 'New staff member'} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save} disabled={!f.name.trim()}>Save</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name"><Input value={f.name} autoFocus onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Role"><Select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })}>{(['manager', 'cashier', 'waiter', 'kitchen', 'owner'] as Role[]).map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</Select></Field>
        <Field label="POS PIN" hint={staff.hasPin ? 'Leave empty to keep the current PIN' : '4–6 digits, used on POS and kitchen screens'}><Input inputMode="numeric" maxLength={6} value={f.pin} onChange={(e) => setF({ ...f, pin: e.target.value.replace(/\D/g, '') })} placeholder={staff.hasPin ? '••••' : ''} /></Field>
        <Field label="Outlet"><Select value={f.outletId} onChange={(e) => setF({ ...f, outletId: e.target.value })}><option value="">All outlets</option>{me.outlets.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</Select></Field>
        {needsPassword && <>
          <Field label="Email" hint="For the admin portal"><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
          <Field label="Password" hint={staff.hasPassword ? 'Leave empty to keep it' : 'At least 8 characters'}><Input type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
        </>}
        <Field label="Phone"><Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
        <Field label="Colour"><input type="color" value={f.color} onChange={(e) => setF({ ...f, color: e.target.value })} className="h-11 w-full cursor-pointer rounded-xl border border-line bg-surface p-1" /></Field>
        <div className="sm:col-span-2"><Toggle checked={f.isActive} onChange={(v) => setF({ ...f, isActive: v })} label="Can sign in" /></div>
      </div>
    </Modal>
  )
}
