'use client'

import { useState } from 'react'
import { Gift, Pencil, Plus, Trash2 } from 'lucide-react'
import { Badge, Button, Card, EmptyState, Field, IconButton, Input, Modal, PageHeader, Spinner, Textarea, Toggle, useUI } from '@/components/ui'
import { ImageField } from '@/components/image-field'
import { api } from '@/lib/api'
import { useData } from '@/lib/hooks'
import { date } from '@/lib/format'
import { useAdmin } from '../session'

type Promo = { id: string; title: string; description: string | null; discountLabel: string; promoCode: string | null; imageUrl: string | null; emoji: string; color: string; showOnMenu: boolean; showOnDisplay: boolean; showOnKiosk: boolean; startsAt: string | null; endsAt: string | null; isActive: boolean }

export default function Promotions() {
  const { token } = useAdmin()
  const { confirm, toast } = useUI()
  const { data, loading, reload } = useData<Promo[]>('/catalog/promotions', token)
  const [edit, setEdit] = useState<Partial<Promo> | null>(null)
  const live = (p: Promo) => p.isActive && (!p.startsAt || new Date(p.startsAt) <= new Date()) && (!p.endsAt || new Date(p.endsAt) >= new Date())
  return (
    <>
      <PageHeader title="Promotions" subtitle="Offers shown on the QR menu (pop-up and offer cards), the self-ordering kiosk and the customer display next to the POS."
        actions={<Button icon={<Plus className="size-4" />} onClick={() => setEdit({ title: '', discountLabel: '', emoji: '🎉', color: '#f97316', showOnMenu: true, showOnDisplay: true, showOnKiosk: true, isActive: true })}>Promotion</Button>} />
      {loading && !data ? <Spinner /> : data?.length ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {data.map((p) => (
            <Card key={p.id} padded={false} className="overflow-hidden">
              <div className="relative flex h-32 items-end bg-gradient-to-br p-4 text-white" style={{ backgroundImage: p.imageUrl ? `linear-gradient(#0003,#000a),url(${p.imageUrl})` : `linear-gradient(135deg, ${p.color}, #1c1917)`, backgroundSize: 'cover' }}>
                <span className="absolute right-4 top-4 text-3xl">{p.emoji}</span>
                <div><div className="font-display text-2xl font-extrabold">{p.discountLabel || '—'}</div><div className="font-semibold">{p.title}</div></div>
              </div>
              <div className="p-4">
                <p className="line-clamp-2 min-h-10 text-sm text-muted">{p.description}</p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <Badge tone={live(p) ? 'success' : 'neutral'} dot>{live(p) ? 'Live' : p.isActive ? 'Scheduled / ended' : 'Off'}</Badge>
                  {p.promoCode && <Badge tone="primary">{p.promoCode}</Badge>}
                  {p.showOnMenu && <Badge>QR menu</Badge>}
                  {p.showOnKiosk !== false && <Badge>Kiosk</Badge>}
                  {p.showOnDisplay && <Badge>Customer display</Badge>}
                </div>
                <div className="mt-3 flex items-center justify-between text-xs text-muted">
                  <span>{p.startsAt || p.endsAt ? `${date(p.startsAt) === '—' ? 'Now' : date(p.startsAt)} → ${date(p.endsAt) === '—' ? 'no end' : date(p.endsAt)}` : 'Always on'}</span>
                  <span>
                    <IconButton label="Edit" onClick={() => setEdit(p)}><Pencil className="size-4" /></IconButton>
                    <IconButton label="Delete" onClick={async () => { if (await confirm({ title: `Delete “${p.title}”?`, danger: true, confirmLabel: 'Delete' })) { await api(`/catalog/promotions/${p.id}`, { method: 'DELETE', token }); toast('Promotion deleted'); void reload() } }}><Trash2 className="size-4" /></IconButton>
                  </span>
                </div>
              </div>
            </Card>
          ))}
        </div>
      ) : <Card><EmptyState icon={<Gift className="size-6" />} title="No promotions yet">Create a “Teh Tarik Tuesday” or a family set offer to show on the QR menu.</EmptyState></Card>}
      {edit && <PromoModal promo={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); void reload() }} />}
    </>
  )
}

function PromoModal({ promo, onClose, onSaved }: { promo: Partial<Promo>; onClose: () => void; onSaved: () => void }) {
  const { token } = useAdmin()
  const { toast } = useUI()
  const [f, setF] = useState<Partial<Promo>>(promo)
  const [busy, setBusy] = useState(false)
  const set = (k: keyof Promo, v: unknown) => setF((x) => ({ ...x, [k]: v }))
  const toLocal = (d?: string | null) => (d ? new Date(d).toISOString().slice(0, 10) : '')
  const save = async () => {
    setBusy(true)
    try {
      const body = { title: f.title, description: f.description || null, discountLabel: f.discountLabel || '', promoCode: f.promoCode || null, imageUrl: f.imageUrl || null, emoji: f.emoji || '🎉', color: f.color || '#f97316', showOnMenu: !!f.showOnMenu, showOnDisplay: !!f.showOnDisplay, showOnKiosk: f.showOnKiosk !== false, isActive: !!f.isActive, startsAt: f.startsAt || null, endsAt: f.endsAt ? `${toLocal(f.endsAt)}T23:59:59` : null }
      await api(promo.id ? `/catalog/promotions/${promo.id}` : '/catalog/promotions', { method: promo.id ? 'PUT' : 'POST', body, token })
      toast('Promotion saved')
      onSaved()
    } catch (e) {
      toast((e as Error).message, 'error')
      setBusy(false)
    }
  }
  return (
    <Modal open onClose={onClose} size="lg" title={promo.id ? 'Edit promotion' : 'New promotion'} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save} disabled={!f.title?.trim()}>Save</Button></>}>
      <div className="grid gap-4 md:grid-cols-[1fr_220px]">
        <div className="grid content-start gap-4">
          <Field label="Title"><Input value={f.title ?? ''} autoFocus onChange={(e) => set('title', e.target.value)} placeholder="Teh Tarik Tuesday" /></Field>
          <div className="grid grid-cols-[1fr_80px_80px] gap-3">
            <Field label="Big label"><Input value={f.discountLabel ?? ''} onChange={(e) => set('discountLabel', e.target.value)} placeholder="15% OFF" /></Field>
            <Field label="Icon"><Input value={f.emoji ?? ''} maxLength={4} className="text-center" onChange={(e) => set('emoji', e.target.value)} /></Field>
            <Field label="Colour"><input type="color" value={f.color ?? '#f97316'} onChange={(e) => set('color', e.target.value)} className="h-11 w-full cursor-pointer rounded-xl border border-line bg-surface p-1" /></Field>
          </div>
          <Field label="Description"><Textarea value={f.description ?? ''} onChange={(e) => set('description', e.target.value)} /></Field>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Promo code"><Input value={f.promoCode ?? ''} onChange={(e) => set('promoCode', e.target.value.toUpperCase())} /></Field>
            <Field label="Starts"><Input type="date" value={toLocal(f.startsAt)} onChange={(e) => set('startsAt', e.target.value || null)} /></Field>
            <Field label="Ends"><Input type="date" value={toLocal(f.endsAt)} onChange={(e) => set('endsAt', e.target.value || null)} /></Field>
          </div>
        </div>
        <div className="grid content-start gap-4">
          <ImageField token={token} value={f.imageUrl} onChange={(u) => set('imageUrl', u)} label="Image (optional)" />
          <Toggle checked={!!f.isActive} onChange={(v) => set('isActive', v)} label="Active" />
          <Toggle checked={!!f.showOnMenu} onChange={(v) => set('showOnMenu', v)} label="On QR menu" />
          <Toggle checked={f.showOnKiosk !== false} onChange={(v) => set('showOnKiosk', v)} label="On kiosk" />
          <Toggle checked={!!f.showOnDisplay} onChange={(v) => set('showOnDisplay', v)} label="On customer display" />
        </div>
      </div>
    </Modal>
  )
}
