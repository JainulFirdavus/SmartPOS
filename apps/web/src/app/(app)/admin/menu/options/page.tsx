'use client'

import { useState } from 'react'
import { Pencil, Plus, SlidersHorizontal, Trash2, X } from 'lucide-react'
import { Badge, Button, Card, EmptyState, Field, IconButton, Input, Modal, PageHeader, Spinner, useUI } from '@/components/ui'
import { api } from '@/lib/api'
import { useData } from '@/lib/hooks'
import { money } from '@/lib/format'
import { useAdmin } from '../../session'

type Group = { id: string; name: string; minSelect: number; maxSelect: number; modifiers: { id?: string; name: string; priceDelta: number; isAvailable: boolean }[] }

export default function OptionsPage() {
  const { token, currency } = useAdmin()
  const { data, loading, reload } = useData<Group[]>('/catalog/modifier-groups', token)
  const [edit, setEdit] = useState<Partial<Group> | null>(null)
  return (
    <>
      <PageHeader title="Options & add-ons" subtitle="Choices guests and cashiers pick when ordering — spice level, size, extra toppings. Link them to dishes in the menu editor."
        actions={<Button icon={<Plus className="size-4" />} onClick={() => setEdit({ name: '', minSelect: 0, maxSelect: 1, modifiers: [{ name: '', priceDelta: 0, isAvailable: true }] })}>Option group</Button>} />
      {loading && !data ? <Spinner /> : data?.length ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {data.map((g) => (
            <Card key={g.id}>
              <div className="flex items-start justify-between">
                <div>
                  <div className="font-display text-lg font-bold">{g.name}</div>
                  <div className="mt-1 flex gap-1.5"><Badge tone={g.minSelect > 0 ? 'primary' : 'neutral'}>{g.minSelect > 0 ? 'Required' : 'Optional'}</Badge><Badge>{g.maxSelect === 1 ? 'Pick one' : `Up to ${g.maxSelect}`}</Badge></div>
                </div>
                <IconButton label="Edit" onClick={() => setEdit(g)}><Pencil className="size-4" /></IconButton>
              </div>
              <ul className="mt-4 grid gap-1.5 text-sm">{g.modifiers.map((m) => <li key={m.id} className="flex justify-between"><span className={m.isAvailable ? '' : 'text-muted line-through'}>{m.name}</span><span className="text-muted">{m.priceDelta ? `+${money(m.priceDelta, currency)}` : 'free'}</span></li>)}</ul>
            </Card>
          ))}
        </div>
      ) : <Card><EmptyState icon={<SlidersHorizontal className="size-6" />} title="No option groups yet">Example: “Spice level” (pick one) or “Add-ons” (pick up to 3, each with a price).</EmptyState></Card>}
      {edit && <GroupModal group={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); void reload() }} />}
    </>
  )
}

function GroupModal({ group, onClose, onSaved }: { group: Partial<Group>; onClose: () => void; onSaved: () => void }) {
  const { token } = useAdmin()
  const { toast, confirm } = useUI()
  const [f, setF] = useState({ name: group.name ?? '', minSelect: group.minSelect ?? 0, maxSelect: group.maxSelect ?? 1, modifiers: group.modifiers ?? [] })
  const [busy, setBusy] = useState(false)
  const setMod = (i: number, patch: Partial<Group['modifiers'][number]>) => setF((x) => ({ ...x, modifiers: x.modifiers.map((m, j) => (j === i ? { ...m, ...patch } : m)) }))
  const save = async () => {
    setBusy(true)
    try {
      const body = { ...f, minSelect: Number(f.minSelect), maxSelect: Number(f.maxSelect), modifiers: f.modifiers.filter((m) => m.name.trim()).map((m) => ({ ...m, priceDelta: Number(m.priceDelta) || 0 })) }
      await api(group.id ? `/catalog/modifier-groups/${group.id}` : '/catalog/modifier-groups', { method: group.id ? 'PUT' : 'POST', body, token })
      toast('Options saved')
      onSaved()
    } catch (e) {
      toast((e as Error).message, 'error')
      setBusy(false)
    }
  }
  return (
    <Modal open onClose={onClose} size="lg" title={group.id ? 'Edit option group' : 'New option group'} footer={<>
      {group.id && <Button variant="ghost" className="mr-auto !text-danger" icon={<Trash2 className="size-4" />} onClick={async () => { if (await confirm({ title: 'Delete this option group?', message: 'It is removed from every dish.', danger: true, confirmLabel: 'Delete' })) { await api(`/catalog/modifier-groups/${group.id}`, { method: 'DELETE', token }); onSaved() } }}>Delete</Button>}
      <Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save} disabled={!f.name.trim()}>Save</Button>
    </>}>
      <div className="grid gap-4">
        <Field label="Group name"><Input value={f.name} autoFocus placeholder="e.g. Spice level" onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Guests must pick at least" hint="0 = optional"><Input type="number" min={0} max={20} value={f.minSelect} onChange={(e) => setF({ ...f, minSelect: Number(e.target.value) })} /></Field>
          <Field label="And at most" hint="1 = pick one"><Input type="number" min={1} max={20} value={f.maxSelect} onChange={(e) => setF({ ...f, maxSelect: Number(e.target.value) })} /></Field>
        </div>
        <div>
          <div className="mb-2 text-sm font-semibold">Choices</div>
          <div className="grid gap-2">
            {f.modifiers.map((m, i) => (
              <div key={i} className="grid grid-cols-[1fr_110px_auto_auto] items-center gap-2">
                <Input value={m.name} placeholder="Choice name" onChange={(e) => setMod(i, { name: e.target.value })} />
                <Input type="number" step="0.10" value={m.priceDelta} onChange={(e) => setMod(i, { priceDelta: e.target.value as never })} aria-label="Extra price" />
                <label className="flex items-center gap-1 text-xs"><input type="checkbox" className="accent-[var(--primary)]" checked={m.isAvailable !== false} onChange={(e) => setMod(i, { isAvailable: e.target.checked })} />On</label>
                <IconButton label="Remove" onClick={() => setF((x) => ({ ...x, modifiers: x.modifiers.filter((_, j) => j !== i) }))}><X className="size-4" /></IconButton>
              </div>
            ))}
          </div>
          <Button variant="soft" size="sm" className="mt-3" icon={<Plus className="size-4" />} onClick={() => setF((x) => ({ ...x, modifiers: [...x.modifiers, { name: '', priceDelta: 0, isAvailable: true }] }))}>Add choice</Button>
        </div>
      </div>
    </Modal>
  )
}
