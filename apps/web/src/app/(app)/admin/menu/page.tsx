'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, Eye, EyeOff, Pencil, Plus, Search, Trash2, UtensilsCrossed } from 'lucide-react'
import { Badge, Button, Card, EmptyState, Field, IconButton, Input, Modal, PageHeader, Select, Spinner, Table, Textarea, Toggle, useUI } from '@/components/ui'
import { ImageField } from '@/components/image-field'
import { api } from '@/lib/api'
import { useData } from '@/lib/hooks'
import { cx, money } from '@/lib/format'
import { useAdmin, useAdminEvents } from '../session'
import { kdsSettings, kdsStation } from '@rp/common/features'

export type Dish = {
  id: string; categoryId: string | null; name: string; description: string | null; price: number; priceMax: number | null; priceUnit: 'ITEM' | 'SET' | 'PIECE'; cost: number; sku: string | null
  imageUrl: string | null; emoji: string; tags: string[]; isAvailable: boolean; isChefSpecial: boolean; isSpicy: boolean; isPopular: boolean; isVegetarian: boolean; discountPercent: number | null
  channels: string[]; station: string; trackStock: boolean; stock: number; lowStock: number; modifierGroupIds: string[]
}
export type Category = { id: string; name: string; description: string | null; imageUrl: string | null; emoji: string; isVisible: boolean; items: Dish[] }
type MenuData = { categories: Category[]; modifierGroups: { id: string; name: string; minSelect: number; maxSelect: number; modifiers: { name: string }[] }[] }

export default function MenuEditor() {
  const { token, currency } = useAdmin()
  const { toast, confirm } = useUI()
  const { data, loading, reload } = useData<MenuData>('/catalog/admin/menu', token)
  useAdminEvents(['menu.changed'], useCallback(() => void reload(), [reload]))
  const [active, setActive] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [dish, setDish] = useState<Partial<Dish> | null>(null)
  const [cat, setCat] = useState<Partial<Category> | null>(null)

  const cats = useMemo(() => (data?.categories ?? []).filter((c) => c.id !== 'uncategorised' || c.items.length), [data])
  useEffect(() => { if (!active && cats[0]) setActive(cats[0].id) }, [cats, active])
  const current = cats.find((c) => c.id === active)
  const query = q.trim().toLowerCase()
  const items = query ? cats.flatMap((c) => c.items).filter((i) => i.name.toLowerCase().includes(query) || i.sku?.toLowerCase().includes(query)) : current?.items ?? []

  const call = async (fn: () => Promise<unknown>, ok?: string) => {
    try {
      await fn()
      if (ok) toast(ok)
      await reload()
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }
  const moveCat = (i: number, d: number) => {
    const ids = cats.filter((c) => c.id !== 'uncategorised').map((c) => c.id)
    const j = i + d
    if (j < 0 || j >= ids.length) return
    ;[ids[i], ids[j]] = [ids[j], ids[i]]
    void call(() => api('/catalog/categories/reorder', { body: { ids }, token }))
  }

  return (
    <>
      <PageHeader title="Menu & dishes" subtitle="One menu for the POS, QR ordering and kiosk. Changes appear on every screen instantly."
        actions={<><Button variant="secondary" icon={<Plus className="size-4" />} onClick={() => setCat({ name: '', emoji: '🍽️', isVisible: true })}>Category</Button><Button icon={<Plus className="size-4" />} onClick={() => setDish({ categoryId: current?.id !== 'uncategorised' ? current?.id : null, priceUnit: 'ITEM', channels: ['POS', 'QR', 'KIOSK'], station: 'kitchen', isAvailable: true, emoji: current?.emoji ?? '🍽️', tags: [], modifierGroupIds: [] })}>Dish</Button></>} />
      {loading && !data ? <Spinner /> : (
        <div className="grid gap-6 lg:grid-cols-[300px_1fr]">
          <Card padded={false} className="h-fit overflow-hidden">
            <div className="border-b border-line px-4 py-3 text-sm font-bold">Categories <span className="text-muted">({cats.length})</span></div>
            <ul className="max-h-[70vh] overflow-y-auto scroll-thin">
              {cats.map((c, i) => (
                <li key={c.id} className={cx('group flex items-center gap-2 border-b border-line px-3 py-2 last:border-0', active === c.id && !query && 'bg-primary-soft')}>
                  <button className="flex min-w-0 flex-1 items-center gap-2.5 text-left" onClick={() => { setActive(c.id); setQ('') }}>
                    <span className="text-xl">{c.emoji}</span>
                    <span className="min-w-0 flex-1"><span className={cx('block truncate text-sm font-semibold', !c.isVisible && 'text-muted line-through')}>{c.name}</span><span className="text-xs text-muted">{c.items.length} dishes</span></span>
                  </button>
                  {c.id !== 'uncategorised' && <div className="flex opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100">
                    <IconButton label="Move up" className="size-7" onClick={() => moveCat(i, -1)}><ArrowUp className="size-3.5" /></IconButton>
                    <IconButton label="Move down" className="size-7" onClick={() => moveCat(i, 1)}><ArrowDown className="size-3.5" /></IconButton>
                    <IconButton label="Edit" className="size-7" onClick={() => setCat(c)}><Pencil className="size-3.5" /></IconButton>
                  </div>}
                </li>
              ))}
              {!cats.length && <li className="p-4 text-sm text-muted">No categories yet.</li>}
            </ul>
          </Card>

          <Card padded={false}>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4">
              <div>
                <div className="font-display text-lg font-bold">{query ? `Search: “${q}”` : current ? <>{current.emoji} {current.name}</> : 'Dishes'}</div>
                <div className="text-xs text-muted">{items.length} dishes</div>
              </div>
              <div className="relative w-full sm:w-72"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" /><Input className="pl-9" placeholder="Search all dishes or SKU" value={q} onChange={(e) => setQ(e.target.value)} /></div>
            </div>
            {items.length ? (
              <Table head={['Dish', 'Price', 'Sold on', 'Stock', 'Available', '']}>
                {items.map((d) => (
                  <tr key={d.id}>
                    <td>
                      <div className="flex items-center gap-3">
                        <span className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-xl bg-surface-2 text-xl">{d.imageUrl ? <img src={d.imageUrl} alt="" className="size-full object-cover" /> : d.emoji}</span>
                        <div className="min-w-0">
                          <div className="truncate font-semibold">{d.name}</div>
                          <div className="mt-0.5 flex flex-wrap gap-1">
                            {d.isPopular && <Badge tone="warning" className="!py-0">★ Popular</Badge>}
                            {d.isChefSpecial && <Badge tone="primary" className="!py-0">Chef</Badge>}
                            {d.isSpicy && <Badge tone="danger" className="!py-0">🌶</Badge>}
                            {d.isVegetarian && <Badge tone="success" className="!py-0">Veg</Badge>}
                            {d.discountPercent ? <Badge tone="danger" className="!py-0">-{d.discountPercent}%</Badge> : null}
                            {d.modifierGroupIds.length > 0 && <Badge className="!py-0">{d.modifierGroupIds.length} options</Badge>}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="whitespace-nowrap font-semibold tabular">{money(d.price, currency)}{d.priceMax ? `–${d.priceMax.toFixed(2)}` : ''}{d.priceUnit !== 'ITEM' && <span className="text-xs text-muted"> / {d.priceUnit === 'SET' ? 'set' : 'pc'}</span>}</td>
                    <td><div className="flex gap-1">{['POS', 'QR', 'KIOSK'].map((ch) => <span key={ch} className={cx('rounded-md px-1.5 py-0.5 text-[10px] font-bold', d.channels.includes(ch) ? 'bg-primary-soft text-primary-deep' : 'bg-surface-2 text-faint line-through')}>{ch}</span>)}</div></td>
                    <td className="text-sm">{d.trackStock ? <span className={cx('font-semibold', d.stock <= d.lowStock && 'text-danger')}>{d.stock}</span> : <span className="text-muted">—</span>}</td>
                    <td><Toggle checked={d.isAvailable} onChange={(v) => void call(() => api(`/catalog/items/${d.id}`, { method: 'PUT', body: { isAvailable: v }, token }), v ? `${d.name} is back on the menu` : `${d.name} marked sold out`)} /></td>
                    <td className="text-right whitespace-nowrap">
                      <IconButton label="Edit" onClick={() => setDish(d)}><Pencil className="size-4" /></IconButton>
                      <IconButton label="Delete" className="hover:!text-danger" onClick={async () => { if (await confirm({ title: `Delete ${d.name}?`, message: 'It disappears from the POS, QR menu and kiosk. Past invoices keep it.', confirmLabel: 'Delete', danger: true })) void call(() => api(`/catalog/items/${d.id}`, { method: 'DELETE', token }), 'Dish deleted') }}><Trash2 className="size-4" /></IconButton>
                    </td>
                  </tr>
                ))}
              </Table>
            ) : <EmptyState icon={<UtensilsCrossed className="size-6" />} title="No dishes here yet" action={<Button size="sm" onClick={() => setDish({ categoryId: current?.id, priceUnit: 'ITEM', channels: ['POS', 'QR', 'KIOSK'], station: 'kitchen', isAvailable: true, tags: [], modifierGroupIds: [] })}>Add a dish</Button>}>Add dishes with photos, prices and options.</EmptyState>}
          </Card>
        </div>
      )}
      {dish && <DishModal dish={dish} categories={cats.filter((c) => c.id !== 'uncategorised')} groups={data?.modifierGroups ?? []} onClose={() => setDish(null)} onSaved={() => { setDish(null); void reload() }} />}
      {cat && <CategoryModal cat={cat} onClose={() => setCat(null)} onSaved={() => { setCat(null); void reload() }} />}
    </>
  )
}

function CategoryModal({ cat, onClose, onSaved }: { cat: Partial<Category>; onClose: () => void; onSaved: () => void }) {
  const { token } = useAdmin()
  const { toast, confirm } = useUI()
  const [f, setF] = useState({ name: cat.name ?? '', description: cat.description ?? '', emoji: cat.emoji ?? '🍽️', imageUrl: cat.imageUrl ?? null, isVisible: cat.isVisible ?? true })
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    try {
      await api(cat.id ? `/catalog/categories/${cat.id}` : '/catalog/categories', { method: cat.id ? 'PUT' : 'POST', body: f, token })
      toast(cat.id ? 'Category saved' : 'Category added')
      onSaved()
    } catch (e) {
      toast((e as Error).message, 'error')
      setBusy(false)
    }
  }
  return (
    <Modal open onClose={onClose} title={cat.id ? 'Edit category' : 'New category'} footer={<>
      {cat.id && <Button variant="ghost" className="mr-auto !text-danger" onClick={async () => { if (await confirm({ title: `Delete ${cat.name}?`, message: 'Dishes in it move to “Other”.', danger: true, confirmLabel: 'Delete' })) { await api(`/catalog/categories/${cat.id}`, { method: 'DELETE', token }); onSaved() } }}>Delete</Button>}
      <Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save} disabled={!f.name.trim()}>Save</Button>
    </>}>
      <div className="grid gap-4">
        <div className="grid grid-cols-[80px_1fr] gap-3">
          <Field label="Icon"><Input value={f.emoji} maxLength={4} className="text-center text-xl" onChange={(e) => setF({ ...f, emoji: e.target.value })} /></Field>
          <Field label="Name"><Input value={f.name} autoFocus onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        </div>
        <Field label="Description" hint="Shown under the category on the QR menu"><Input value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <ImageField token={token} value={f.imageUrl} onChange={(url) => setF({ ...f, imageUrl: url })} label="Category photo (optional)" aspect="aspect-[3/1]" />
        <Toggle checked={f.isVisible} onChange={(v) => setF({ ...f, isVisible: v })} label="Show this category" description="Hidden categories stay in the menu editor only" />
      </div>
    </Modal>
  )
}

function DishModal({ dish, categories, groups, onClose, onSaved }: { dish: Partial<Dish>; categories: Category[]; groups: MenuData['modifierGroups']; onClose: () => void; onSaved: () => void }) {
  const { token, has } = useAdmin()
  const { data: settings } = useData<{ kds?: any }>('/orders/settings', token)
  const stations = kdsSettings(settings?.kds).stations
  const { toast } = useUI()
  const [f, setF] = useState<Partial<Dish>>({ ...dish })
  const [tags, setTags] = useState((dish.tags ?? []).join(', '))
  const [busy, setBusy] = useState(false)
  const set = <K extends keyof Dish>(k: K, v: Dish[K]) => setF((x) => ({ ...x, [k]: v }))
  const save = async () => {
    setBusy(true)
    try {
      const body = {
        categoryId: f.categoryId || null, name: f.name, description: f.description || null, price: Number(f.price) || 0, priceMax: f.priceMax ? Number(f.priceMax) : null, priceUnit: f.priceUnit, cost: Number(f.cost) || 0,
        sku: f.sku || null, imageUrl: f.imageUrl || null, emoji: f.emoji || '🍽️', tags: tags.split(',').map((t) => t.trim()).filter(Boolean), isAvailable: f.isAvailable ?? true, isChefSpecial: !!f.isChefSpecial, isSpicy: !!f.isSpicy,
        isPopular: !!f.isPopular, isVegetarian: !!f.isVegetarian, discountPercent: f.discountPercent ? Number(f.discountPercent) : null, channels: f.channels, station: f.station || 'kitchen', trackStock: !!f.trackStock,
        stock: Number(f.stock) || 0, lowStock: Number(f.lowStock ?? 5), modifierGroupIds: f.modifierGroupIds ?? [],
      }
      await api(f.id ? `/catalog/items/${f.id}` : '/catalog/items', { method: f.id ? 'PUT' : 'POST', body, token })
      toast(f.id ? 'Dish saved' : 'Dish added')
      onSaved()
    } catch (e) {
      toast((e as Error).message, 'error')
      setBusy(false)
    }
  }
  const toggleIn = (k: 'channels' | 'modifierGroupIds', v: string) => setF((x) => ({ ...x, [k]: (x[k] ?? []).includes(v) ? (x[k] ?? []).filter((y) => y !== v) : [...(x[k] ?? []), v] }))

  return (
    <Modal open onClose={onClose} size="xl" title={f.id ? `Edit ${dish.name}` : 'New dish'} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} disabled={!f.name?.trim() || f.price === undefined || f.price === null || (f.price as unknown) === ''} onClick={save}>Save dish</Button></>}>
      <div className="grid gap-6 md:grid-cols-[1fr_260px]">
        <div className="grid content-start gap-4">
          <div className="grid grid-cols-[72px_1fr] gap-3">
            <Field label="Icon"><Input value={f.emoji ?? ''} maxLength={4} className="text-center text-xl" onChange={(e) => set('emoji', e.target.value)} /></Field>
            <Field label="Dish name"><Input value={f.name ?? ''} autoFocus onChange={(e) => set('name', e.target.value)} /></Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Category"><Select value={f.categoryId ?? ''} onChange={(e) => set('categoryId', e.target.value || null)}><option value="">— None —</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.emoji} {c.name}</option>)}</Select></Field>
            <Field label="Kitchen station" hint={<>Which kitchen screen tab shows it · <a href="/admin/settings?tab=kds" className="font-semibold text-primary hover:underline">Manage stations</a></>}>
              <div className="flex items-center gap-2">
                <span className="size-4 shrink-0 rounded-full" style={{ background: kdsStation(settings?.kds, f.station ?? 'kitchen').color }} />
                <Select value={f.station ?? 'kitchen'} onChange={(e) => set('station', e.target.value)}>
                  {stations.map((st) => <option key={st.key} value={st.key}>{st.name}</option>)}
                  {f.station && !stations.some((st) => st.key === f.station) && <option value={f.station}>{kdsStation(settings?.kds, f.station).name} (removed)</option>}
                </Select>
              </div>
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-4">
            <Field label="Price"><Input type="number" step="0.01" min="0" value={f.price ?? ''} onChange={(e) => set('price', e.target.value as never)} /></Field>
            <Field label="Up to" hint="For size ranges"><Input type="number" step="0.01" min="0" value={f.priceMax ?? ''} onChange={(e) => set('priceMax', (e.target.value || null) as never)} /></Field>
            <Field label="Per"><Select value={f.priceUnit ?? 'ITEM'} onChange={(e) => set('priceUnit', e.target.value as Dish['priceUnit'])}><option value="ITEM">Item</option><option value="SET">Set</option><option value="PIECE">Piece</option></Select></Field>
            <Field label="Discount %"><Input type="number" min="0" max="100" value={f.discountPercent ?? ''} onChange={(e) => set('discountPercent', (e.target.value || null) as never)} /></Field>
          </div>
          <Field label="Description"><Textarea value={f.description ?? ''} maxLength={500} onChange={(e) => set('description', e.target.value)} placeholder="What makes it special?" /></Field>
          <Field label="Tags" hint="Comma separated, e.g. halal, bestseller"><Input value={tags} onChange={(e) => setTags(e.target.value)} /></Field>
          <div className="grid gap-3 rounded-2xl border border-line p-4 sm:grid-cols-2">
            <Toggle checked={!!f.isPopular} onChange={(v) => set('isPopular', v)} label="★ Popular" />
            <Toggle checked={!!f.isChefSpecial} onChange={(v) => set('isChefSpecial', v)} label="Chef special" />
            <Toggle checked={!!f.isSpicy} onChange={(v) => set('isSpicy', v)} label="🌶 Spicy" />
            <Toggle checked={!!f.isVegetarian} onChange={(v) => set('isVegetarian', v)} label="Vegetarian" />
          </div>
          <div>
            <div className="mb-2 text-sm font-semibold">Options & add-ons</div>
            {groups.length ? <div className="flex flex-wrap gap-2">{groups.map((g) => <button key={g.id} type="button" onClick={() => toggleIn('modifierGroupIds', g.id)} className={cx('rounded-xl border px-3 py-2 text-sm font-semibold transition', f.modifierGroupIds?.includes(g.id) ? 'border-primary bg-primary-soft text-primary-deep' : 'border-line hover:bg-surface-2')}>{g.name}<span className="ml-1 text-xs text-muted">({g.modifiers.length})</span></button>)}</div> : <p className="text-sm text-muted">Create option groups (spice level, size, add-ons) under “Options & add-ons”.</p>}
          </div>
        </div>
        <div className="grid content-start gap-4">
          <ImageField token={token} value={f.imageUrl} onChange={(url) => set('imageUrl', url)} />
          <div>
            <div className="mb-2 text-sm font-semibold">Sell on</div>
            <div className="grid gap-2">{[['POS', 'POS & mobile POS'], ['QR', 'QR menu ordering'], ['KIOSK', 'Self-ordering kiosk']].map(([k, l]) => <label key={k} className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-[var(--primary)]" checked={f.channels?.includes(k) ?? false} onChange={() => toggleIn('channels', k)} />{l}</label>)}</div>
          </div>
          <Toggle checked={f.isAvailable ?? true} onChange={(v) => set('isAvailable', v)} label="Available now" description="Turn off when sold out" />
          <div className="grid gap-3 rounded-2xl border border-line p-4">
            <Toggle checked={!!f.trackStock} onChange={(v) => set('trackStock', v)} label="Track stock" description={has('inventory') ? 'Sold out automatically at 0' : 'Basic stock count'} />
            {f.trackStock && <div className="grid grid-cols-2 gap-3"><Field label="In stock"><Input type="number" value={f.stock ?? 0} onChange={(e) => set('stock', e.target.value as never)} /></Field><Field label="Low at"><Input type="number" value={f.lowStock ?? 5} onChange={(e) => set('lowStock', e.target.value as never)} /></Field></div>}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Cost" hint="For profit reports"><Input type="number" step="0.01" min="0" value={f.cost ?? ''} onChange={(e) => set('cost', e.target.value as never)} /></Field>
            <Field label="SKU"><Input value={f.sku ?? ''} onChange={(e) => set('sku', e.target.value)} /></Field>
          </div>
        </div>
      </div>
    </Modal>
  )
}
