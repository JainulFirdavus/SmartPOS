'use client'

import { useEffect, useMemo, useState } from 'react'
import { Banknote, Check, CheckCircle2, CreditCard, Delete, Minus, Plus, Printer, QrCode, Users, X } from 'lucide-react'
import { priceBill, round2, type PaymentMethod } from '@rp/common/money'
import { Badge, Button, Field, Input, Modal, Segmented, Textarea } from '@/components/ui'
import { Receipt, type InvoiceView, type StoreView } from '@/components/receipt'
import { cx, minutesSince } from '@/lib/format'

export type MenuItem = { id: string; name: string; price: number; priceMax: number | null; discountPercent: number | null; emoji: string; imageUrl: string | null; isAvailable: boolean; trackStock: boolean; stock: number; modifierGroupIds: string[]; categoryId: string | null; sku: string | null; isPopular: boolean }
export type ModGroup = { id: string; name: string; minSelect: number; maxSelect: number; modifiers: { id: string; name: string; priceDelta: number; isAvailable: boolean }[] }
export type CartLine = { key: string; itemId?: string; name: string; unit: number; qty: number; modifierIds: string[]; modifierNames: string[]; note: string; custom?: boolean; emoji?: string }
export type Settings = Record<string, any> & { currency: string; taxRate: number; taxLabel: string; serviceChargeRate: number; cashRounding: boolean; paymentMethods: Record<string, boolean>; printer: Record<string, any>; posLayout: Record<string, any> }

export const salePrice = (i: Pick<MenuItem, 'price' | 'discountPercent'>) => (i.discountPercent ? round2((i.price * (100 - i.discountPercent)) / 100) : Number(i.price))

/* ---------------- Modifiers ---------------- */

export function ModifierModal({ item, groups, money, onClose, onAdd }: { item: MenuItem; groups: ModGroup[]; money: (n: number) => string; onClose: () => void; onAdd: (line: Omit<CartLine, 'key'>) => void }) {
  const [picked, setPicked] = useState<Record<string, string[]>>({})
  const [qty, setQty] = useState(1)
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const extra = groups.flatMap((g) => g.modifiers.filter((m) => picked[g.id]?.includes(m.id))).reduce((s, m) => s + m.priceDelta, 0)
  const unit = round2(salePrice(item) + extra)
  const toggle = (g: ModGroup, id: string) => {
    setError(null)
    setPicked((p) => {
      const cur = p[g.id] ?? []
      if (g.maxSelect === 1) return { ...p, [g.id]: cur[0] === id && g.minSelect === 0 ? [] : [id] }
      if (cur.includes(id)) return { ...p, [g.id]: cur.filter((x) => x !== id) }
      if (cur.length >= g.maxSelect) return p
      return { ...p, [g.id]: [...cur, id] }
    })
  }
  const add = () => {
    const missing = groups.find((g) => (picked[g.id]?.length ?? 0) < g.minSelect)
    if (missing) return setError(`Choose ${missing.name}`)
    const mods = groups.flatMap((g) => g.modifiers.filter((m) => picked[g.id]?.includes(m.id)))
    onAdd({ itemId: item.id, name: item.name, unit, qty, modifierIds: mods.map((m) => m.id), modifierNames: mods.map((m) => m.name), note: note.trim(), emoji: item.emoji })
  }
  return (
    <Modal open onClose={onClose} size="lg" title={<span className="flex items-center gap-2"><span className="text-2xl">{item.emoji}</span>{item.name}</span>} footer={<>
      <div className="mr-auto flex items-center gap-2 rounded-2xl bg-surface-2 p-1"><button className="grid size-11 place-items-center rounded-xl bg-surface" onClick={() => setQty((q) => Math.max(1, q - 1))}><Minus className="size-5" /></button><span className="w-8 text-center text-lg font-bold">{qty}</span><button className="grid size-11 place-items-center rounded-xl bg-surface" onClick={() => setQty((q) => q + 1)}><Plus className="size-5" /></button></div>
      <Button size="lg" onClick={add}>Add · {money(unit * qty)}</Button>
    </>}>
      <div className="grid gap-5">
        {groups.map((g) => (
          <div key={g.id}>
            <div className="mb-2 flex items-baseline justify-between"><span className="font-bold">{g.name}</span><span className="text-xs text-muted">{g.minSelect ? 'Required' : 'Optional'}{g.maxSelect > 1 ? ` · up to ${g.maxSelect}` : ''}</span></div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {g.modifiers.filter((m) => m.isAvailable).map((m) => {
                const on = picked[g.id]?.includes(m.id)
                return <button key={m.id} onClick={() => toggle(g, m.id)} className={cx('min-h-14 rounded-2xl border-2 px-3 py-2 text-left text-sm font-semibold transition active:scale-[.98]', on ? 'border-primary bg-primary-soft' : 'border-line bg-surface hover:bg-surface-2')}>{m.name}{m.priceDelta !== 0 && <span className="block text-xs text-muted">+{money(m.priceDelta)}</span>}</button>
              })}
            </div>
          </div>
        ))}
        <Field label="Note for the kitchen"><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Less oil, no onion…" /></Field>
        {error && <div className="rounded-xl bg-danger-soft px-4 py-2 text-sm font-semibold text-danger">{error}</div>}
      </div>
    </Modal>
  )
}

/* ---------------- Custom item & discount ---------------- */

export function CustomItemModal({ onClose, onAdd }: { onClose: () => void; onAdd: (name: string, price: number) => void }) {
  const [name, setName] = useState('')
  const [price, setPrice] = useState('')
  return (
    <Modal open onClose={onClose} size="sm" title="Custom item" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button disabled={!name.trim() || !(Number(price) > 0)} onClick={() => onAdd(name.trim(), Number(price))}>Add</Button></>}>
      <div className="grid gap-4"><Field label="Name"><Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Open food / misc" /></Field><Field label="Price"><Input type="number" step="0.01" min="0" value={price} onChange={(e) => setPrice(e.target.value)} /></Field></div>
    </Modal>
  )
}

export function DiscountModal({ value, subtotal, money, onClose, onApply }: { value: { type: 'percent' | 'amount'; value: number }; subtotal: number; money: (n: number) => string; onClose: () => void; onApply: (v: { type: 'percent' | 'amount'; value: number }) => void }) {
  const [type, setType] = useState(value.type)
  const [v, setV] = useState(value.value ? String(value.value) : '')
  const amount = type === 'percent' ? (subtotal * (Number(v) || 0)) / 100 : Number(v) || 0
  return (
    <Modal open onClose={onClose} size="sm" title="Discount" footer={<><Button variant="ghost" className="mr-auto" onClick={() => onApply({ type: 'percent', value: 0 })}>Remove</Button><Button onClick={() => onApply({ type, value: Number(v) || 0 })}>Apply {money(Math.min(amount, subtotal))}</Button></>}>
      <div className="grid gap-4">
        <Segmented value={type} onChange={setType} options={[{ value: 'percent', label: '%' }, { value: 'amount', label: 'Amount' }]} />
        <div className="flex flex-wrap gap-2">{(type === 'percent' ? [5, 10, 15, 20, 50] : [1, 2, 5, 10]).map((n) => <Button key={n} variant="secondary" size="sm" onClick={() => setV(String(n))}>{type === 'percent' ? `${n}%` : money(n)}</Button>)}</div>
        <Input type="number" min="0" step="0.01" value={v} onChange={(e) => setV(e.target.value)} autoFocus className="!h-14 text-center text-2xl font-bold" />
      </div>
    </Modal>
  )
}

/* ---------------- Payment (ported from POS PaymentModal) ---------------- */

const METHODS: { id: PaymentMethod; label: string; icon: typeof Banknote }[] = [
  { id: 'cash', label: 'Cash', icon: Banknote },
  { id: 'card', label: 'Card', icon: CreditCard },
  { id: 'qr', label: 'DuitNow QR', icon: QrCode },
]
const KEYS = ['7', '8', '9', '4', '5', '6', '1', '2', '3', '.', '0', 'del']

export function PaymentModal({ subtotal, discount, settings, money, crm, onClose, onPay, onCustomerPrompt }: { subtotal: number; discount: number; settings: Settings; money: (n: number) => string; crm: boolean; onClose: () => void; onPay: (p: { method: PaymentMethod; paid: number; customerPhone?: string; customerName?: string }) => Promise<void>; onCustomerPrompt?: (method: PaymentMethod | null, amount: number) => void }) {
  const methods = METHODS.filter((m) => settings.paymentMethods?.[m.id])
  const [method, setMethod] = useState<PaymentMethod>(methods[0]?.id ?? 'cash')
  const [tendered, setTendered] = useState('')
  const [phone, setPhone] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const pricing = useMemo(() => priceBill(subtotal, { discount, paymentMethod: method, paid: Number(tendered) || undefined }, { taxRate: Number(settings.taxRate), taxLabel: settings.taxLabel, serviceChargeRate: Number(settings.serviceChargeRate), cashRounding: settings.cashRounding }), [subtotal, discount, method, tendered, settings])
  const total = pricing.total
  const paid = method === 'cash' ? Number(tendered || 0) : total
  const change = Math.max(0, round2(paid - total))
  const canPay = !busy && (method !== 'cash' || paid >= total - 0.001)
  const quick = useMemo(() => [...new Set([total, ...[5, 10, 20, 50, 100].map((n) => Math.ceil(total / n) * n)])].filter((v) => v > 0).slice(0, 5), [total])
  useEffect(() => { onCustomerPrompt?.(method, total); return () => onCustomerPrompt?.(null, 0) }, [method, total, onCustomerPrompt])
  const press = (k: string) => setTendered((t) => {
    if (k === 'del') return t.slice(0, -1)
    if (k === '.' && t.includes('.')) return t
    if (t.includes('.') && t.split('.')[1].length >= 2) return t
    if (t.length >= 9) return t
    return t === '0' && k !== '.' ? k : t + k
  })
  const submit = async () => {
    if (!canPay) return
    setBusy(true)
    try {
      await onPay({ method, paid: method === 'cash' ? paid : total, customerPhone: phone || undefined, customerName: name || undefined })
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return
      if (method === 'cash' && /^[\d.]$/.test(e.key)) press(e.key)
      else if (method === 'cash' && e.key === 'Backspace') press('del')
      else if (e.key === 'Enter') { e.preventDefault(); void submit() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <Modal open onClose={onClose} size="xl" title="Take payment">
      <div className="grid gap-6 md:grid-cols-2">
        <div className="grid content-start gap-3">
          <div className="rounded-3xl bg-surface-2 p-5">
            <div className="grid gap-1 text-sm">
              <div className="flex justify-between"><span className="text-muted">Subtotal</span><span>{money(pricing.subtotal)}</span></div>
              {pricing.discount > 0 && <div className="flex justify-between text-success"><span>Discount</span><span>-{money(pricing.discount)}</span></div>}
              {pricing.serviceCharge > 0 && <div className="flex justify-between"><span className="text-muted">Service charge</span><span>{money(pricing.serviceCharge)}</span></div>}
              {pricing.taxRate > 0 && <div className="flex justify-between"><span className="text-muted">{pricing.taxLabel} {pricing.taxRate}%</span><span>{money(pricing.tax)}</span></div>}
              {pricing.rounding !== 0 && <div className="flex justify-between"><span className="text-muted">Rounding</span><span>{money(pricing.rounding)}</span></div>}
            </div>
            <div className="mt-3 flex items-end justify-between border-t border-line pt-3"><span className="font-bold">Total</span><span className="font-display text-4xl font-extrabold tabular">{money(total)}</span></div>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {methods.map((m) => <button key={m.id} onClick={() => setMethod(m.id)} className={cx('flex h-20 flex-col items-center justify-center gap-1.5 rounded-2xl border-2 font-bold transition', method === m.id ? 'border-primary bg-primary-soft text-primary' : 'border-line hover:bg-surface-2')}><m.icon className="size-6" />{m.label}</button>)}
          </div>
          {crm && <div className="grid grid-cols-2 gap-2"><Input placeholder="Customer phone (points)" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} /><Input placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} /></div>}
        </div>
        <div className="grid content-start gap-3">
          {method === 'cash' ? <>
            <div className="flex items-end justify-between rounded-2xl border-2 border-line px-4 py-3"><span className="text-sm text-muted">Received</span><span className="font-display text-3xl font-extrabold tabular">{money(Number(tendered) || 0)}</span></div>
            <div className="flex flex-wrap gap-2">{quick.map((q) => <Button key={q} variant="soft" size="sm" onClick={() => setTendered(String(q))}>{money(q)}</Button>)}</div>
            <div className="grid grid-cols-3 gap-2">{KEYS.map((k) => <button key={k} onClick={() => press(k)} className="no-select h-14 rounded-2xl bg-surface-2 text-xl font-bold transition active:scale-95 hover:bg-line">{k === 'del' ? <Delete className="mx-auto size-5" /> : k}</button>)}</div>
            <div className={cx('flex justify-between rounded-2xl px-4 py-3 font-bold', paid >= total ? 'bg-success-soft text-success' : 'bg-surface-2 text-muted')}><span>Change</span><span className="font-display text-2xl tabular">{money(change)}</span></div>
          </> : method === 'qr' ? (
            <div className="grid place-items-center gap-3 rounded-3xl bg-white p-6 text-center text-stone-800">
              {settings.duitnowQrImage ? <img src={settings.duitnowQrImage} alt="DuitNow QR" className="size-56 object-contain" /> : <QrCode className="size-24 text-stone-300" />}
              <div className="text-sm">The customer scans the QR to pay <b>{money(total)}</b>.<br />It is also shown on the customer display.</div>
            </div>
          ) : (
            <div className="grid place-items-center gap-3 rounded-3xl bg-surface-2 p-10 text-center"><CreditCard className="size-14 text-primary" /><div className="text-sm text-muted">Charge <b className="text-ink">{money(total)}</b> on the card terminal, then confirm here.</div></div>
          )}
          <Button size="xl" variant="success" disabled={!canPay} loading={busy} icon={<CheckCircle2 className="size-6" />} onClick={submit}>{method === 'cash' ? (paid >= total ? `Complete · change ${money(change)}` : 'Enter amount received') : 'Payment received'}</Button>
        </div>
      </div>
    </Modal>
  )
}

/* ---------------- Receipt after payment ---------------- */

export function ReceiptModal({ invoice, store, onClose, onPrint, printLabel }: { invoice: InvoiceView; store: StoreView; onClose: () => void; onPrint: () => void; printLabel: string }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Enter' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <Modal open onClose={onClose} size="md" title={<span className="flex items-center gap-2 text-success"><Check className="size-6" />Paid · {invoice.number}</span>} footer={<><Button variant="secondary" icon={<Printer className="size-4" />} onClick={onPrint}>{printLabel}</Button><Button size="lg" onClick={onClose}>New order</Button></>}>
      {invoice.change > 0 && <div className="mb-4 rounded-2xl bg-success-soft p-4 text-center"><div className="text-sm font-semibold text-success">Change due</div><div className="font-display text-4xl font-extrabold text-success">{new Intl.NumberFormat('en', { style: 'currency', currency: store.currency || 'MYR' }).format(invoice.change)}</div></div>}
      <div className="-mx-6 -mb-5 bg-stone-100 px-6 py-5"><Receipt invoice={invoice} store={store} /></div>
    </Modal>
  )
}

/* ---------------- Tables ---------------- */

export type TableRow = { id: string; name: string; area: string; seats: number; billId: string | null; billTotal: number; guests: number | null; openedAt: string | null; pendingOrders: number; readyOrders: number; isActive: boolean }

export function TablesModal({ tables, money, currentBillId, onClose, onPick }: { tables: TableRow[]; money: (n: number) => string; currentBillId: string | null; onClose: () => void; onPick: (t: TableRow) => void }) {
  const areas = [...new Set(tables.map((t) => t.area))]
  const [area, setArea] = useState(areas[0] ?? '')
  const list = tables.filter((t) => t.isActive && (!area || t.area === area))
  return (
    <Modal open onClose={onClose} size="full" title="Tables" subtitle="Tap a free table to start an order, or an occupied one to open its bill.">
      {areas.length > 1 && <div className="mb-4"><Segmented value={area} onChange={setArea} options={areas.map((a) => ({ value: a, label: a }))} /></div>}
      <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
        {list.map((t) => (
          <button key={t.id} onClick={() => onPick(t)} className={cx('relative flex aspect-square flex-col justify-between rounded-3xl border-2 p-4 text-left transition active:scale-95', t.billId ? 'border-primary/50 bg-primary-soft' : 'border-line bg-surface hover:bg-surface-2', currentBillId && t.billId === currentBillId && 'ring-4 ring-primary')}>
            <div className="flex items-start justify-between"><span className="font-display text-2xl font-extrabold">{t.name}</span>{t.pendingOrders > 0 && <Badge tone="warning">{t.pendingOrders} new</Badge>}{t.readyOrders > 0 && !t.pendingOrders && <Badge tone="success">ready</Badge>}</div>
            {t.billId ? <div><div className="font-bold tabular">{money(t.billTotal)}</div><div className="flex items-center gap-1 text-xs text-muted"><Users className="size-3" />{t.guests} · {t.openedAt ? `${minutesSince(t.openedAt)} min` : ''}</div></div> : <div className="text-xs font-semibold text-muted">Free · {t.seats} seats</div>}
          </button>
        ))}
      </div>
    </Modal>
  )
}

/* ---------------- Shift ---------------- */

export function ShiftModal({ shift, money, onClose, onOpen, onCloseShift }: { shift: any; money: (n: number) => string; onClose: () => void; onOpen: (cash: number) => Promise<void>; onCloseShift: (counted: number, notes: string) => Promise<any> }) {
  const [cash, setCash] = useState('')
  const [notes, setNotes] = useState('')
  const [result, setResult] = useState<any>(null)
  const [busy, setBusy] = useState(false)
  if (result) return (
    <Modal open onClose={onClose} size="sm" title="Shift closed" footer={<Button onClick={onClose}>Done</Button>}>
      <div className="grid gap-2 text-sm">
        {[['Opening float', result.openingCash], ['Cash sales', result.cashSales], ['Expected in drawer', result.expectedCash], ['Counted', result.countedCash], ['Card sales', result.cardSales], ['QR sales', result.qrSales]].map(([l, v]) => <div key={l as string} className="flex justify-between"><span className="text-muted">{l}</span><b>{money(Number(v))}</b></div>)}
        <div className={cx('mt-2 flex justify-between rounded-2xl p-3 font-bold', Math.abs(result.difference) < 0.01 ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger')}><span>Difference</span><span>{money(result.difference)}</span></div>
      </div>
    </Modal>
  )
  return (
    <Modal open onClose={onClose} size="sm" title={shift ? 'Close shift' : 'Open shift'} subtitle={shift ? `Opened by ${shift.openedBy} with ${money(shift.openingCash)}` : 'Count the cash float in the drawer'} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} disabled={cash === ''} onClick={async () => { setBusy(true); try { if (shift) setResult(await onCloseShift(Number(cash), notes)); else { await onOpen(Number(cash)); onClose() } } finally { setBusy(false) } }}>{shift ? 'Close shift' : 'Open shift'}</Button></>}>
      <div className="grid gap-4">
        <Field label={shift ? 'Cash counted in drawer' : 'Opening cash'}><Input type="number" step="0.01" min="0" autoFocus value={cash} onChange={(e) => setCash(e.target.value)} className="!h-14 text-center text-2xl font-bold" /></Field>
        {shift && <Field label="Notes"><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>}
      </div>
    </Modal>
  )
}

export function ReasonModal({ title, label = 'Reason', confirmLabel, danger, onClose, onConfirm }: { title: string; label?: string; confirmLabel: string; danger?: boolean; onClose: () => void; onConfirm: (reason: string) => void }) {
  const [reason, setReason] = useState('')
  return (
    <Modal open onClose={onClose} size="sm" title={title} footer={<><Button variant="secondary" onClick={onClose}>Back</Button><Button variant={danger ? 'danger' : 'primary'} onClick={() => onConfirm(reason)}>{confirmLabel}</Button></>}>
      <Field label={label}><Input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
    </Modal>
  )
}

export function CloseX({ onClick }: { onClick: () => void }) {
  return <button onClick={onClick} className="grid size-8 place-items-center rounded-lg text-muted hover:bg-surface-2"><X className="size-4" /></button>
}
