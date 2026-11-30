'use client'

import { useState } from 'react'
import { Pencil, Plus, Store } from 'lucide-react'
import { Badge, Button, Card, Field, IconButton, Input, Modal, PageHeader, Textarea, Toggle, useUI } from '@/components/ui'
import { api } from '@/lib/api'
import { useAdmin, type Outlet } from '../session'

export default function OutletsPage() {
  const { token, me, refresh, has, ent } = useAdmin()
  const [edit, setEdit] = useState<Partial<Outlet> | null>(null)
  return (
    <>
      <PageHeader title="Outlets" subtitle={has('multi_outlet') ? `Branches of ${me.merchant.name}. Your plan allows ${ent.limits.outlets === -1 ? 'unlimited' : ent.limits.outlets} outlets.` : 'More than one outlet is part of the Premium plan.'}
        actions={<Button icon={<Plus className="size-4" />} onClick={() => setEdit({ name: '', isActive: true })}>Outlet</Button>} />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {me.outlets.map((o) => (
          <Card key={o.id}>
            <div className="flex items-start justify-between">
              <span className="grid size-11 place-items-center rounded-2xl bg-primary-soft text-primary-deep"><Store className="size-5" /></span>
              <IconButton label="Edit" onClick={() => setEdit(o)}><Pencil className="size-4" /></IconButton>
            </div>
            <div className="mt-3 font-display text-lg font-bold">{o.name}</div>
            <div className="mt-1 text-sm text-muted">{o.address || 'No address yet'}</div>
            <div className="mt-3 flex gap-2"><Badge tone={o.isActive ? 'success' : 'neutral'} dot>{o.isActive ? 'Open' : 'Closed'}</Badge>{o.phone && <Badge>{o.phone}</Badge>}</div>
          </Card>
        ))}
      </div>
      {edit && <OutletModal outlet={edit} token={token} onClose={() => setEdit(null)} onSaved={async () => { setEdit(null); await refresh() }} />}
    </>
  )
}

function OutletModal({ outlet, token, onClose, onSaved }: { outlet: Partial<Outlet>; token: string; onClose: () => void; onSaved: () => void }) {
  const { toast } = useUI()
  const [f, setF] = useState({ name: outlet.name ?? '', address: outlet.address ?? '', phone: outlet.phone ?? '', isActive: outlet.isActive ?? true })
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    try {
      await api(outlet.id ? `/identity/outlets/${outlet.id}` : '/identity/outlets', { method: outlet.id ? 'PUT' : 'POST', body: outlet.id ? f : { name: f.name, address: f.address, phone: f.phone }, token })
      onSaved()
    } catch (e) {
      toast((e as Error).message, 'error')
      setBusy(false)
    }
  }
  return (
    <Modal open onClose={onClose} title={outlet.id ? 'Edit outlet' : 'New outlet'} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save} disabled={!f.name.trim()}>Save</Button></>}>
      <div className="grid gap-4">
        <Field label="Name"><Input value={f.name} autoFocus onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Address"><Textarea value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field>
        <Field label="Phone"><Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
        {outlet.id && <Toggle checked={f.isActive} onChange={(v) => setF({ ...f, isActive: v })} label="Outlet is open" />}
      </div>
    </Modal>
  )
}
