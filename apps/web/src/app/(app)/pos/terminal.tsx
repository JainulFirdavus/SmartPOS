'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowRightLeft, Bell, Bluetooth, ChefHat, ChevronUp, ClipboardList, Combine, LayoutGrid, Lock, Minus, MoreVertical, PackagePlus, Percent, Plus, Printer,
  ReceiptText, RefreshCw, Search, Send, ShoppingBag, Split, Store, Trash2, Truck, UserRound, UtensilsCrossed, Vault, Wifi, WifiOff, X,
} from 'lucide-react'
import { CHANNEL_LABELS, hasFeature, type Channel, type Entitlements } from '@rp/common/features'
import { priceBill, round2, type PaymentMethod } from '@rp/common/money'
import { ThemeRoot, type Appearance } from '@/components/theme'
import { Badge, Button, EmptyState, IconButton, Modal, Spinner, useUI } from '@/components/ui'
import type { InvoiceView, StoreView } from '@/components/receipt'
import { api, setToken } from '@/lib/api'
import { beep } from '@/lib/hooks'
import { connect, type RealtimeEvent } from '@/lib/socket'
import { cx, minutesSince, money as fmtMoney, time } from '@/lib/format'
import { connectBluetooth, connectUsb, localPrinterMode, printReceipt, setLocalPrinterMode, type PrinterMode } from '@/lib/printing'
import {
  CustomItemModal, DiscountModal, ModifierModal, PaymentModal, ReasonModal, ReceiptModal, ShiftModal, TablesModal, salePrice,
  type CartLine, type MenuItem, type ModGroup, type Settings, type TableRow,
} from './parts'

type Category = { id: string; name: string; emoji: string; items: MenuItem[] }
type Menu = { restaurant: { name: string; logoUrl: string | null; accentColor: string }; categories: Category[]; modifierGroups: ModGroup[] }
type OrderItem = { id: string; name: string; qty: number; unitPrice: number; total: number; modifiers: { name: string }[]; note: string | null; kdsDone: boolean }
type Order = { id: string; number: string; channel: Channel; type: string; status: string; tableName: string | null; customerName: string | null; note: string | null; createdAt: string; createdBy: string; items: OrderItem[]; subtotal: number }
type Bill = { id: string; label: string; type: 'dine_in' | 'takeaway' | 'delivery'; tableId: string | null; guests: number; version: number; subtotal: number; itemCount: number; openedAt: string; orders: Order[]; customerName?: string | null; isSplit: boolean }
type Boot = { outletId: string; settings: Settings; bills: Bill[]; pendingOrders: Order[]; entitlements: Entitlements; shift: any }

const TILE: Record<string, string> = { sm: 'min-h-24 text-xs', md: 'min-h-32 text-sm', lg: 'min-h-40 text-base', xl: 'min-h-48 text-lg' }

export default function Terminal({ token, mode, deviceType, deviceId, onLock }: { token: string; mode: 'staff' | 'owner'; deviceType: string; deviceId?: string; onLock: () => void }) {
  const { toast, confirm } = useUI()
  const [boot, setBoot] = useState<Boot | null>(null)
  const [menu, setMenu] = useState<Menu | null>(null)
  const [tables, setTables] = useState<TableRow[]>([])
  const [me, setMe] = useState<{ name: string; role: string } | null>(null)
  const [online, setOnline] = useState(true)
  const [cat, setCat] = useState<string>('all')
  const [q, setQ] = useState('')
  const [cart, setCart] = useState<CartLine[]>([])
  const [orderType, setOrderType] = useState<'dine_in' | 'takeaway' | 'delivery'>('dine_in')
  const [billId, setBillId] = useState<string | null>(null)
  const [tableId, setTableId] = useState<string | null>(null)
  const [discount, setDiscount] = useState<{ type: 'percent' | 'amount'; value: number }>({ type: 'percent', value: 0 })
  const [modal, setModal] = useState<null | 'tables' | 'incoming' | 'custom' | 'discount' | 'pay' | 'shift' | 'menu' | 'bills' | 'merge' | 'move' | 'split' | 'cancel'>(null)
  const [modItem, setModItem] = useState<MenuItem | null>(null)
  const [receipt, setReceipt] = useState<{ invoice: InvoiceView; store: StoreView } | null>(null)
  const [busy, setBusy] = useState(false)
  const [cartOpen, setCartOpen] = useState(false)
  const [printerMode, setPrinterModeState] = useState<PrinterMode>('browser')
  const [calls, setCalls] = useState<{ id: string; tableName: string; reason: string; at: string }[]>([])
  const socketRef = useRef<ReturnType<typeof connect> | null>(null)
  const headers = deviceType === 'MOBILE_POS' ? { 'x-device-type': 'MOBILE_POS' } : undefined

  const call = useCallback(<T,>(path: string, opts: { method?: string; body?: unknown } = {}) => api<T>(path, { ...opts, token, headers }), [token, deviceType])

  const settings = boot?.settings
  const money = useCallback((n: number) => fmtMoney(n, settings?.currency ?? 'MYR'), [settings?.currency])
  const ent = boot?.entitlements
  const crm = !!ent && hasFeature(ent, 'crm')

  const loadBoot = useCallback(async () => {
    try {
      const b = await call<Boot>('/orders/pos/bootstrap')
      setBoot(b)
      setPrinterModeState(localPrinterMode(b.settings.printer.mode as PrinterMode))
      setBillId((cur) => (cur && !b.bills.some((x) => x.id === cur) ? null : cur))
    } catch (e) {
      if ((e as { status?: number }).status === 401) onLock()
      else toast((e as Error).message, 'error')
    }
  }, [call, onLock, toast])
  const loadMenu = useCallback(() => call<Menu>('/catalog/menu?channel=POS').then(setMenu).catch((e) => toast(e.message, 'error')), [call, toast])
  const loadTables = useCallback(() => call<TableRow[]>('/orders/tables').then(setTables).catch(() => {}), [call])

  useEffect(() => {
    void loadBoot()
    void loadMenu()
    void loadTables()
    call<{ user: { name: string; role: string } }>('/identity/me').then((r) => setMe(r.user)).catch(() => {})
  }, [loadBoot, loadMenu, loadTables, call])

  useEffect(() => { if (settings && !cart.length && !billId) setOrderType(settings.defaultOrderType ?? 'dine_in') }, [settings?.defaultOrderType]) // eslint-disable-line react-hooks/exhaustive-deps

  // Realtime: orders, bills, menu, settings, table calls.
  const reloadSoon = useRef<number | null>(null)
  useEffect(() => {
    const socket = connect(token)
    socketRef.current = socket
    if (deviceId) socket.on('connect', () => socket.emit('display:join', { code: deviceId.slice(0, 8) }))
    socket.on('connect', () => setOnline(true))
    socket.on('disconnect', () => setOnline(false))
    socket.on('display:request', () => pushDisplay.current())
    socket.on('event', (e: RealtimeEvent) => {
      if (e.type === 'order.created' && e.data.order?.status === 'pending') {
        beep(3)
        toast(`New ${CHANNEL_LABELS[e.data.order.channel as Channel]} order #${e.data.order.number}${e.data.order.tableName ? ` · ${e.data.order.tableName}` : ''}`, 'info')
      }
      if (e.type === 'table.call') {
        beep(1)
        setCalls((c) => [...c.filter((x) => !(x.tableName === e.data.tableName && x.reason === e.data.reason)).slice(-5), { id: `${Date.now()}-${Math.random()}`, tableName: e.data.tableName, reason: e.data.reason, at: e.data.at }])
      }
      if (e.type === 'menu.changed') void loadMenu()
      if (e.type === 'settings.changed') void loadBoot()
      if (e.type.startsWith('order.') || e.type === 'bill.changed' || e.type === 'invoice.created' || e.type === 'tables.changed' || e.type === 'shift.changed') {
        if (reloadSoon.current) window.clearTimeout(reloadSoon.current)
        reloadSoon.current = window.setTimeout(() => { void loadBoot(); void loadTables() }, 150)
      }
      if (e.type === 'device.changed' && e.data.deviceId === deviceId && e.data.isActive === false) { setToken('device', null); setToken('staff', null) }
    })
    return () => { socket.disconnect() }
  }, [token, deviceId, loadBoot, loadMenu, loadTables, toast])

  const bill = boot?.bills.find((b) => b.id === billId) ?? null
  const table = tables.find((t) => t.id === (bill?.tableId ?? tableId)) ?? null
  const pending = boot?.pendingOrders ?? []

  const items = useMemo(() => {
    const all = (menu?.categories ?? []).flatMap((c) => c.items)
    const query = q.trim().toLowerCase()
    if (query) return all.filter((i) => i.name.toLowerCase().includes(query) || i.sku?.toLowerCase() === query)
    if (cat === 'all') return all.filter((i) => i.isPopular).concat(all.filter((i) => !i.isPopular)).slice(0, 400)
    return menu?.categories.find((c) => c.id === cat)?.items ?? []
  }, [menu, cat, q])

  const cartSubtotal = round2(cart.reduce((s, l) => s + l.unit * l.qty, 0))
  const subtotal = round2(cartSubtotal + (bill?.subtotal ?? 0))
  const discountAmount = round2(Math.min(subtotal, discount.type === 'percent' ? (subtotal * discount.value) / 100 : discount.value))
  const preview = settings ? priceBill(subtotal, { discount: discountAmount, paymentMethod: 'card' }, { taxRate: Number(settings.taxRate), taxLabel: settings.taxLabel, serviceChargeRate: Number(settings.serviceChargeRate), cashRounding: settings.cashRounding }) : null
  const cartCount = cart.reduce((s, l) => s + l.qty, 0) + (bill?.itemCount ?? 0)

  // Mirror to this terminal's customer display.
  const pushDisplay = useRef<() => void>(() => {})
  pushDisplay.current = () => {
    if (!deviceId || !socketRef.current) return
    const lines = [...(bill?.orders ?? []).filter((o) => !['rejected', 'cancelled', 'pending'].includes(o.status)).flatMap((o) => o.items.filter((i) => i.qty > 0).map((i) => ({ id: i.id, name: i.name, qty: i.qty, price: Number(i.unitPrice) }))), ...cart.map((l) => ({ id: l.key, name: l.name, qty: l.qty, price: l.unit, emoji: l.emoji }))]
    socketRef.current.emit('cart:update', { code: deviceId.slice(0, 8), payload: { items: lines, subtotal, discount: discountAmount, tax: preview?.tax ?? 0, taxLabel: settings?.taxLabel, total: preview?.total ?? 0, cashier: me?.name, label: bill?.label ?? (table ? `Table ${table.name}` : orderType === 'takeaway' ? 'Takeaway' : '') } })
  }
  useEffect(() => { pushDisplay.current() }, [cart, bill, subtotal, discountAmount, me?.name])

  const displayMessage = useCallback((method: PaymentMethod | null, amount: number) => {
    if (!deviceId || !socketRef.current) return
    const payload = method === 'qr' ? { text: 'Scan the DuitNow QR to pay', kind: 'qr', amount, duration: 120000 } : method === 'card' ? { text: 'Please tap or insert your card', duration: 15000 } : { text: '' }
    socketRef.current.emit('display:message', { code: deviceId.slice(0, 8), payload })
  }, [deviceId])

  /* ---- cart ---- */
  const addItem = (i: MenuItem) => {
    if (!i.isAvailable) return toast(`${i.name} is sold out`, 'error')
    if (i.modifierGroupIds.length) return setModItem(i)
    pushLine({ itemId: i.id, name: i.name, unit: salePrice(i), qty: 1, modifierIds: [], modifierNames: [], note: '', emoji: i.emoji })
  }
  const pushLine = (line: Omit<CartLine, 'key'>) => {
    const key = `${line.itemId ?? line.name}|${line.modifierIds.sort().join(',')}|${line.note}|${line.custom ? line.unit : ''}`
    setCart((c) => (c.some((l) => l.key === key) ? c.map((l) => (l.key === key ? { ...l, qty: l.qty + line.qty } : l)) : [...c, { ...line, key }]))
  }
  const setQty = (key: string, qty: number) => setCart((c) => (qty <= 0 ? c.filter((l) => l.key !== key) : c.map((l) => (l.key === key ? { ...l, qty } : l))))
  const reset = () => {
    setCart([])
    setBillId(null)
    setTableId(null)
    setDiscount({ type: 'percent', value: 0 })
    setOrderType(settings?.defaultOrderType ?? 'dine_in')
    setCartOpen(false)
  }
  const linesPayload = () => cart.map((l) => (l.custom ? { custom: true, name: l.name, price: l.unit, qty: l.qty, note: l.note || undefined } : { itemId: l.itemId, qty: l.qty, modifierIds: l.modifierIds, note: l.note || undefined }))

  /** Sends the new round to the kitchen. Returns the bill the order joined. */
  const send = async (): Promise<Bill | null> => {
    if (!cart.length) return bill
    if (orderType === 'dine_in' && !bill && !tableId) {
      setModal('tables')
      toast('Choose a table for this dine-in order', 'info')
      return null
    }
    setBusy(true)
    try {
      const r = bill
        ? await call<{ bill: Bill }>(`/orders/bills/${bill.id}/orders`, { body: { lines: linesPayload() } })
        : await call<{ bill: Bill }>('/orders/orders', { body: { type: orderType, tableId: orderType === 'dine_in' ? tableId : null, lines: linesPayload() } })
      setCart([])
      setBillId(r.bill?.id ?? null)
      setTableId(null)
      toast(`Sent to kitchen${r.bill ? ` · ${r.bill.label}` : ''}`)
      await loadBoot()
      void loadTables()
      return r.bill
    } catch (e) {
      toast((e as Error).message, 'error')
      return null
    } finally {
      setBusy(false)
    }
  }

  const openPay = async () => {
    if (!cart.length && !bill) return
    // Takeaway/delivery with a fresh cart and no bill → pay in one step. Otherwise send first, then pay the bill.
    if (bill || orderType === 'dine_in') {
      if (cart.length) {
        const b = await send()
        if (!b) return
      }
    }
    setModal('pay')
  }

  const afterPaid = async (invoice: any) => {
    const store: StoreView = { storeName: settings!.storeName, address: settings!.address, phone: settings!.phone, taxLabel: settings!.taxLabel, taxNumber: settings!.taxNumber, receiptFooter: settings!.receiptFooter, currency: settings!.currency, paperWidth: settings!.printer.width }
    setModal(null)
    setReceipt({ invoice, store })
    reset()
    void loadBoot()
    void loadTables()
    const kick = invoice.paymentMethod === 'cash' && settings!.printer.openDrawerOnCash
    if (kick) void call('/orders/drawer/open', { body: { reason: 'sale', invoiceNumber: invoice.number, amount: Number(invoice.total) } }).catch(() => {})
    if (settings!.printer.autoPrint && printerMode !== 'browser' && !(printerMode === 'network')) {
      try { await printReceipt({ invoice: { ...invoice, cashierName: invoice.cashierName }, store, mode: printerMode, token, kickDrawer: kick, drawerPin: settings!.printer.drawerPin }) } catch (e) { toast(`Printer: ${(e as Error).message}`, 'error') }
    }
    socketRef.current?.emit('sale:complete', { code: deviceId?.slice(0, 8), payload: { total: invoice.total, change: invoice.change } })
  }

  const pay = async (p: { method: PaymentMethod; paid: number; customerPhone?: string; customerName?: string }) => {
    try {
      if (bill) {
        const fresh = boot!.bills.find((b) => b.id === bill.id)
        const inv = await call<any>(`/orders/bills/${bill.id}/checkout`, { body: { paymentMethod: p.method, paid: p.paid, discount: discountAmount, version: fresh?.version, customerPhone: p.customerPhone, customerName: p.customerName } })
        await afterPaid(inv)
      } else {
        const r = await call<{ invoice: any }>('/orders/pos/sale', { body: { type: orderType === 'dine_in' ? 'takeaway' : orderType, lines: linesPayload(), discount: discountAmount, paymentMethod: p.method, paid: p.paid, customerPhone: p.customerPhone, customerName: p.customerName } })
        await afterPaid(r.invoice)
      }
    } catch (e) {
      toast((e as Error).message, 'error')
      if (/changed meanwhile/.test((e as Error).message)) void loadBoot()
    }
  }

  const pickTable = async (t: TableRow) => {
    setModal(null)
    setOrderType('dine_in')
    if (t.billId) {
      if (cart.length && billId && billId !== t.billId && !(await confirm({ title: 'Switch table?', message: 'Items not sent yet stay in the cart and will go to the new table.', confirmLabel: 'Switch' }))) return
      setBillId(t.billId)
      setTableId(null)
    } else {
      setBillId(null)
      setTableId(t.id)
    }
    setCartOpen(true)
  }

  const accept = async (o: Order) => {
    try {
      await call(`/orders/orders/${o.id}/accept`, { method: 'POST' })
      toast(`#${o.number} accepted`)
      void loadBoot()
      void loadTables()
    } catch (e) { toast((e as Error).message, 'error') }
  }
  const reject = async (o: Order) => {
    try {
      await call(`/orders/orders/${o.id}/reject`, { body: { reason: 'Sorry, we cannot take this order right now' } })
      void loadBoot()
    } catch (e) { toast((e as Error).message, 'error') }
  }
  const voidLine = async (item: OrderItem, qty: number) => {
    try {
      await call(`/orders/order-items/${item.id}`, { method: 'PATCH', body: { qty } })
      void loadBoot()
    } catch (e) { toast((e as Error).message, 'error') }
  }

  const lock = () => { reset(); onLock() }

  if (!boot || !menu || !settings) return <ThemeRoot theme="pos"><Spinner className="min-h-dvh" label="Opening the register…" /></ThemeRoot>

  const posLook = (settings.appearance as { pos?: Appearance } | undefined)?.pos
  const aurora = posLook?.style === 'aurora'
  const preset = !aurora && settings.posTheme && settings.posTheme !== 'service' ? settings.posTheme : undefined
  const layout = settings.posLayout ?? {}
  // POS layout options from the original POS app: category menu position / size, order panel width.
  const menuPos: 'left' | 'top' | 'bottom' = layout.menuPosition ?? 'left'
  const RAIL = { sm: 'md:w-24', md: 'md:w-28 xl:w-36', lg: 'md:w-40 xl:w-44' }[(layout.menuSize as 'sm' | 'md' | 'lg') ?? 'md'] ?? 'md:w-28 xl:w-36'
  const CHIP = { sm: 'px-2.5 py-1.5 text-[11px]', md: 'px-3 py-2 text-xs', lg: 'px-4 py-2.5 text-sm' }[(layout.menuSize as 'sm' | 'md' | 'lg') ?? 'md'] ?? 'px-3 py-2 text-xs'
  const CART = { sm: 'lg:w-[340px]', md: 'lg:w-[380px] xl:w-[420px]', lg: 'lg:w-[480px]' }[(layout.cartWidth as 'sm' | 'md' | 'lg') ?? 'md'] ?? 'lg:w-[380px] xl:w-[420px]'
  const chipBar = (where: string) => (
    <div className={cx('flex gap-2 overflow-x-auto px-3 scrollbar-none', where)}>
      {[{ id: 'all', name: 'Popular', emoji: '⭐' }, ...menu.categories].map((c) => <button key={c.id} onClick={() => { setCat(c.id); setQ('') }} className={cx('flex shrink-0 items-center gap-1.5 rounded-full font-bold', CHIP, cat === c.id && !q ? 'bg-primary text-on-primary' : 'bg-surface-2')}>{c.emoji} {c.name}</button>)}
    </div>
  )
  const contextLabel = bill ? bill.label : tableId ? `Table ${tables.find((t) => t.id === tableId)?.name}` : orderType === 'takeaway' ? 'Takeaway' : orderType === 'delivery' ? 'Delivery' : 'No table'

  const cartPanel = (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
        <button onClick={() => setModal('tables')} className="flex min-w-0 items-center gap-2 text-left">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary">{orderType === 'dine_in' ? <UtensilsCrossed className="size-5" /> : orderType === 'delivery' ? <Truck className="size-5" /> : <ShoppingBag className="size-5" />}</span>
          <span className="min-w-0"><span className="block truncate font-display text-lg font-extrabold">{contextLabel}</span><span className="text-xs text-muted">{bill ? `${bill.guests} guests · open ${minutesSince(bill.openedAt)} min` : orderType === 'dine_in' ? 'Tap to choose a table' : 'New order'}</span></span>
        </button>
        <div className="flex gap-1">
          {bill && <IconButton label="Bill actions" onClick={() => setModal('bills')}><MoreVertical className="size-5" /></IconButton>}
          {(cart.length > 0 || bill) && <IconButton label="Clear" onClick={reset}><X className="size-5" /></IconButton>}
          <IconButton label="Close" className="lg:hidden" onClick={() => setCartOpen(false)}><ChevronUp className="size-5 rotate-180" /></IconButton>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2 scroll-thin">
        {bill?.orders.filter((o) => !['rejected', 'cancelled'].includes(o.status)).map((o) => (
          <div key={o.id} className="mb-2 rounded-2xl bg-surface-2/60 p-2.5">
            <div className="mb-1 flex items-center justify-between px-1 text-xs"><span className="font-bold">#{o.number} · {CHANNEL_LABELS[o.channel]}</span><Badge tone={o.status === 'pending' ? 'warning' : o.status === 'ready' ? 'success' : 'neutral'} className="!py-0.5">{o.status}</Badge></div>
            {o.items.filter((i) => i.qty > 0).map((i) => (
              <div key={i.id} className="group flex items-center gap-2 rounded-xl px-1 py-1 text-sm">
                <span className="w-6 text-center font-bold">{i.qty}</span>
                <span className="min-w-0 flex-1"><span className={cx('block truncate', i.kdsDone && 'text-muted')}>{i.name}</span>{(i.modifiers.length > 0 || i.note) && <span className="block truncate text-xs text-muted">{[...i.modifiers.map((m) => m.name), i.note].filter(Boolean).join(' · ')}</span>}</span>
                <span className="tabular text-muted">{money(i.total)}</span>
                {o.status !== 'pending' && <button className="grid size-7 place-items-center rounded-lg text-muted opacity-60 hover:bg-danger-soft hover:text-danger group-hover:opacity-100" title="Remove one" onClick={() => voidLine(i, i.qty - 1)}><Minus className="size-3.5" /></button>}
              </div>
            ))}
          </div>
        ))}
        {cart.length > 0 && bill && <div className="mb-1 mt-3 px-1 text-xs font-bold uppercase tracking-wide text-primary">New round · not sent</div>}
        {cart.map((l) => (
          <div key={l.key} className="animate-pop flex items-center gap-2 rounded-2xl px-2 py-2">
            <span className="text-xl">{l.emoji ?? '🍽️'}</span>
            <div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold">{l.name}</div>{(l.modifierNames.length > 0 || l.note) && <div className="truncate text-xs text-muted">{[...l.modifierNames, l.note].filter(Boolean).join(' · ')}</div>}<div className="text-xs text-muted">{money(l.unit)}</div></div>
            <div className="flex items-center gap-1 rounded-xl bg-surface-2 p-0.5">
              <button className="grid size-8 place-items-center rounded-lg hover:bg-line" onClick={() => setQty(l.key, l.qty - 1)}>{l.qty === 1 ? <Trash2 className="size-3.5 text-danger" /> : <Minus className="size-4" />}</button>
              <span className="w-6 text-center text-sm font-bold">{l.qty}</span>
              <button className="grid size-8 place-items-center rounded-lg hover:bg-line" onClick={() => setQty(l.key, l.qty + 1)}><Plus className="size-4" /></button>
            </div>
            <span className="w-16 text-right text-sm font-bold tabular">{money(l.unit * l.qty)}</span>
          </div>
        ))}
        {!cart.length && !bill?.orders.length && <EmptyState icon={<ShoppingBag className="size-6" />} title="Cart is empty">Tap dishes to add them.</EmptyState>}
      </div>
      <div className="border-t border-line p-3">
        <div className="mb-3 grid gap-1 px-1 text-sm">
          <div className="flex justify-between text-muted"><span>Subtotal · {cartCount} items</span><span className="tabular">{money(subtotal)}</span></div>
          {discountAmount > 0 && <div className="flex justify-between text-success"><span>Discount</span><span className="tabular">-{money(discountAmount)}</span></div>}
          {preview && preview.serviceCharge > 0 && <div className="flex justify-between text-muted"><span>Service</span><span className="tabular">{money(preview.serviceCharge)}</span></div>}
          {preview && preview.tax > 0 && <div className="flex justify-between text-muted"><span>{settings.taxLabel} {settings.taxRate}%</span><span className="tabular">{money(preview.tax)}</span></div>}
          <div className="flex items-end justify-between pt-1"><span className="font-bold">Total</span><span className="font-display text-3xl font-extrabold tabular">{money(preview?.total ?? 0)}</span></div>
        </div>
        <div className="grid grid-cols-[auto_1fr_1.3fr] gap-2">
          <Button variant="secondary" size="lg" className="!px-3" onClick={() => setModal('discount')} disabled={!subtotal} aria-label="Discount"><Percent className="size-5" /></Button>
          <Button variant="secondary" size="lg" icon={<Send className="size-5" />} disabled={!cart.length || busy} onClick={() => void send()}>Kitchen</Button>
          <Button size="lg" variant="success" disabled={(!cart.length && !bill) || busy || me?.role === 'waiter'} onClick={() => void openPay()}>Pay {preview ? money(preview.total) : ''}</Button>
        </div>
      </div>
    </div>
  )

  return (
    <ThemeRoot theme="pos" preset={preset} appearance={aurora ? posLook : undefined} className="flex h-dvh flex-col overflow-hidden">
      {/* Top bar */}
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line bg-sidebar px-3">
        <span className="hidden items-center gap-2 font-display font-extrabold sm:flex"><Store className="size-5 text-primary" />{menu.restaurant.name}</span>
        <div className="flex rounded-xl bg-surface-2 p-1">
          {(['dine_in', 'takeaway', 'delivery'] as const).map((t) => <button key={t} disabled={!!bill} onClick={() => { setOrderType(t); if (t !== 'dine_in') setTableId(null) }} className={cx('h-8 whitespace-nowrap rounded-lg px-3 text-xs font-bold transition disabled:opacity-60', orderType === t ? 'bg-primary text-on-primary' : 'text-muted')}>{t === 'dine_in' ? 'Dine-in' : t === 'takeaway' ? 'Takeaway' : 'Delivery'}</button>)}
        </div>
        <Button size="sm" variant="secondary" icon={<LayoutGrid className="size-4" />} onClick={() => setModal('tables')}>Tables</Button>
        <Button size="sm" variant={pending.length ? 'primary' : 'secondary'} className={pending.length ? 'animate-ring' : ''} icon={<Bell className="size-4" />} onClick={() => setModal('incoming')}>{pending.length || ''}<span className="hidden md:inline">{pending.length ? ' new' : 'Orders'}</span></Button>
        <Button size="sm" variant="secondary" icon={<ClipboardList className="size-4" />} onClick={() => setModal('bills')} className="hidden sm:inline-flex">Bills {boot.bills.length}</Button>
        <div className="ml-auto flex items-center gap-1">
          {online ? <Wifi className="size-4 text-success" /> : <WifiOff className="size-4 text-danger" />}
          <span className="hidden text-sm font-semibold md:inline">{me?.name}</span>
          <IconButton label="Menu" onClick={() => setModal('menu')}><MoreVertical className="size-5" /></IconButton>
          {mode === 'staff' && <IconButton label="Lock" onClick={lock}><Lock className="size-5" /></IconButton>}
        </div>
      </header>

      {calls.length > 0 && (
        <div className="flex flex-wrap gap-2 border-b border-line bg-warning-soft px-3 py-2">
          {calls.map((c) => <button key={c.id} onClick={() => setCalls((x) => x.filter((y) => y.id !== c.id))} className="flex items-center gap-2 rounded-xl bg-surface px-3 py-1.5 text-sm font-bold text-warning"><Bell className="size-4" />{c.tableName}: {c.reason === 'bill' ? 'wants the bill' : 'calls a waiter'} · {time(c.at)}<X className="size-3.5" /></button>)}
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        {/* Categories */}
        <nav className={cx('hidden shrink-0 flex-col gap-1 overflow-y-auto border-r border-line bg-sidebar p-2 scroll-thin', RAIL, menuPos === 'left' && 'md:flex')}>
          {[{ id: 'all', name: 'Popular', emoji: '⭐' }, ...menu.categories].map((c) => (
            <button key={c.id} onClick={() => { setCat(c.id); setQ('') }} className={cx('flex flex-col items-center gap-1 rounded-2xl px-2 py-3 text-center text-xs font-bold transition', cat === c.id && !q ? 'bg-primary text-on-primary' : 'text-sidebar-ink hover:bg-surface-2')}>
              <span className="text-2xl">{c.emoji}</span><span className="line-clamp-2">{c.name}</span>
            </button>
          ))}
        </nav>

        {/* Products */}
        <main className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center gap-2 p-3">
            <div className="relative flex-1"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search dishes or scan SKU" className="h-11 w-full rounded-xl border border-line bg-surface pl-9 pr-3 text-sm outline-none focus:border-primary" /></div>
            <Button variant="secondary" icon={<PackagePlus className="size-4" />} onClick={() => setModal('custom')}><span className="hidden sm:inline">Custom</span></Button>
          </div>
          {chipBar(cx('pb-2', menuPos === 'left' && 'md:hidden', menuPos === 'bottom' && 'md:hidden'))}
          <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-28 scroll-thin lg:pb-3">
            {layout.view === 'list' ? (
              <div className="grid gap-1.5">
                {items.map((i) => <button key={i.id} onClick={() => addItem(i)} className={cx('flex items-center gap-3 rounded-2xl border border-line bg-surface px-3 py-2.5 text-left transition active:scale-[.99]', !i.isAvailable && 'opacity-40')}><span className="text-2xl">{i.emoji}</span><span className="min-w-0 flex-1 truncate font-semibold">{i.name}</span>{layout.showStock && i.trackStock && <Badge tone={i.stock < 5 ? 'danger' : 'neutral'}>{i.stock}</Badge>}<span className="font-bold tabular text-primary">{money(salePrice(i))}</span></button>)}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
                {items.map((i) => {
                  const inCart = cart.filter((l) => l.itemId === i.id).reduce((s, l) => s + l.qty, 0)
                  return (
                    <button key={i.id} onClick={() => addItem(i)} className={cx('no-select relative flex flex-col overflow-hidden rounded-2xl border border-line bg-surface text-left shadow-card transition active:scale-[.97]', TILE[layout.tileSize ?? 'md'], !i.isAvailable && 'opacity-40')}>
                      {layout.showImages && i.imageUrl ? <img src={i.imageUrl} alt="" className="h-20 w-full object-cover" /> : <div className="grid h-14 place-items-center bg-surface-2 text-3xl">{i.emoji}</div>}
                      <div className="flex flex-1 flex-col p-2.5">
                        <span className="line-clamp-2 font-semibold leading-tight">{i.name}</span>
                        <span className="mt-auto flex items-end justify-between pt-1"><span className="font-bold tabular text-primary">{money(salePrice(i))}</span>{layout.showStock && i.trackStock && <span className={cx('text-[11px]', i.stock < 5 ? 'text-danger' : 'text-muted')}>{i.stock} left</span>}</span>
                      </div>
                      {inCart > 0 && <span className="absolute right-2 top-2 grid size-7 place-items-center rounded-full bg-primary text-xs font-bold text-on-primary shadow">{inCart}</span>}
                      {!i.isAvailable && <span className="absolute inset-x-0 top-6 text-center text-xs font-extrabold uppercase text-danger">Sold out</span>}
                      {i.modifierGroupIds.length > 0 && <span className="absolute left-2 top-2 rounded-md bg-black/50 px-1.5 text-[10px] font-bold text-white">options</span>}
                    </button>
                  )
                })}
              </div>
            )}
            {!items.length && <EmptyState title="No dishes" />}
          </div>
          {menuPos === 'bottom' && chipBar('hidden border-t border-line bg-sidebar py-2.5 md:flex')}
        </main>

        {/* Cart (desktop) */}
        <aside className={cx('hidden shrink-0 border-l border-line bg-surface lg:block', CART)}>{cartPanel}</aside>
      </div>

      {/* Cart (mobile POS) */}
      <button onClick={() => setCartOpen(true)} className="fixed inset-x-3 bottom-3 z-20 flex h-16 items-center gap-3 rounded-2xl bg-primary px-4 text-on-primary shadow-2xl lg:hidden" style={{ marginBottom: 'env(safe-area-inset-bottom)' }}>
        <span className="grid size-10 place-items-center rounded-xl bg-white/20 font-bold">{cartCount}</span><span className="font-bold">{contextLabel}</span><span className="ml-auto font-display text-xl font-extrabold">{money(preview?.total ?? 0)}</span>
      </button>
      {cartOpen && <div className="fixed inset-0 z-30 lg:hidden"><div className="absolute inset-0 bg-black/50" onClick={() => setCartOpen(false)} /><div className="animate-pop absolute inset-x-0 bottom-0 top-12 rounded-t-3xl bg-surface">{cartPanel}</div></div>}

      {/* Modals */}
      {modItem && <ModifierModal item={modItem} groups={menu.modifierGroups.filter((g) => modItem.modifierGroupIds.includes(g.id))} money={money} onClose={() => setModItem(null)} onAdd={(l) => { pushLine(l); setModItem(null) }} />}
      {modal === 'custom' && <CustomItemModal onClose={() => setModal(null)} onAdd={(name, price) => { pushLine({ name, unit: price, qty: 1, modifierIds: [], modifierNames: [], note: '', custom: true, emoji: '🧾' }); setModal(null) }} />}
      {modal === 'discount' && <DiscountModal value={discount} subtotal={subtotal} money={money} onClose={() => setModal(null)} onApply={(v) => { setDiscount(v); setModal(null) }} />}
      {modal === 'tables' && <TablesModal tables={tables} money={money} currentBillId={billId} onClose={() => setModal(null)} onPick={(t) => void pickTable(t)} />}
      {modal === 'pay' && <PaymentModal subtotal={bill ? bill.subtotal : cartSubtotal} discount={discountAmount} settings={settings} money={money} crm={crm} onClose={() => setModal(null)} onPay={pay} onCustomerPrompt={displayMessage} />}
      {receipt && <ReceiptModal invoice={receipt.invoice} store={receipt.store} printLabel={printerMode === 'browser' ? 'Print' : `Print (${printerMode})`} onClose={() => setReceipt(null)} onPrint={async () => { try { await printReceipt({ invoice: receipt.invoice as never, store: receipt.store, mode: printerMode, token, reprint: true }) } catch (e) { toast((e as Error).message, 'error') } }} />}
      {modal === 'incoming' && <IncomingModal orders={pending} money={money} onClose={() => setModal(null)} onAccept={accept} onReject={reject} />}
      {modal === 'bills' && <BillsModal bills={boot.bills} current={bill} money={money} onClose={() => setModal(null)} onOpen={(b) => { setBillId(b.id); setTableId(null); setOrderType(b.type); setModal(null); setCartOpen(true) }} onAction={(a) => setModal(a)} />}
      {modal === 'merge' && bill && <PickBillModal title={`Merge another bill into ${bill.label}`} bills={boot.bills.filter((b) => b.id !== bill.id)} money={money} onClose={() => setModal(null)} onPick={async (b) => { try { await call(`/orders/bills/${bill.id}/merge`, { body: { fromBillId: b.id } }); toast(`${b.label} merged`); setModal(null); void loadBoot(); void loadTables() } catch (e) { toast((e as Error).message, 'error') } }} />}
      {modal === 'move' && bill && <TablesModal tables={tables.filter((t) => !t.billId)} money={money} currentBillId={null} onClose={() => setModal(null)} onPick={async (t) => { try { await call(`/orders/bills/${bill.id}`, { method: 'PATCH', body: { tableId: t.id } }); toast(`Moved to ${t.name}`); setModal(null); void loadBoot(); void loadTables() } catch (e) { toast((e as Error).message, 'error') } }} />}
      {modal === 'split' && bill && <SplitModal bill={bill} money={money} onClose={() => setModal(null)} onSplit={async (items) => { try { const r = await call<{ target: Bill }>(`/orders/bills/${bill.id}/split`, { body: { items } }); toast('Bill split'); setModal(null); await loadBoot(); setBillId(r.target.id) } catch (e) { toast((e as Error).message, 'error') } }} />}
      {modal === 'cancel' && bill && <ReasonModal title={`Cancel ${bill.label}?`} confirmLabel="Cancel bill" danger onClose={() => setModal(null)} onConfirm={async (reason) => { try { await call(`/orders/bills/${bill.id}/cancel`, { body: { reason: reason || undefined } }); toast('Bill cancelled'); setModal(null); reset(); void loadBoot(); void loadTables() } catch (e) { toast((e as Error).message, 'error') } }} />}
      {modal === 'shift' && <ShiftModal shift={boot.shift} money={money} onClose={() => { setModal(null); void loadBoot() }} onOpen={async (cash) => { await call('/orders/shifts/open', { body: { openingCash: cash } }); toast('Shift opened') }} onCloseShift={async (counted, notes) => call(`/orders/shifts/${boot.shift.id}/close`, { body: { countedCash: counted, notes } })} />}
      {modal === 'menu' && <Modal open onClose={() => setModal(null)} size="sm" title="Register">
        <div className="grid gap-2">
          <Button variant="secondary" size="lg" icon={<Vault className="size-5" />} onClick={() => setModal('shift')}>{boot.shift ? 'Close shift / cash count' : 'Open shift'}</Button>
          <Button variant="secondary" size="lg" icon={<ReceiptText className="size-5" />} onClick={async () => { await call('/orders/drawer/open', { body: { reason: 'no_sale', note: 'Opened from POS menu' } }).catch(() => {}); toast('Drawer open logged') }}>Open cash drawer (no sale)</Button>
          <div className="mt-2 text-xs font-bold uppercase tracking-wide text-muted">Receipt printer on this device</div>
          <div className="grid grid-cols-2 gap-2">
            {(['browser', 'network', 'bluetooth', 'usb'] as PrinterMode[]).map((m) => <Button key={m} variant={printerMode === m ? 'primary' : 'secondary'} onClick={async () => { try { if (m === 'bluetooth') await connectBluetooth(); if (m === 'usb') await connectUsb(); setLocalPrinterMode(m); setPrinterModeState(m); toast(`Printing via ${m}`) } catch (e) { toast((e as Error).message, 'error') } }} icon={m === 'bluetooth' ? <Bluetooth className="size-4" /> : <Printer className="size-4" />}>{m === 'browser' ? 'Print dialog' : m[0].toUpperCase() + m.slice(1)}</Button>)}
          </div>
          {deviceId && <div className="mt-2 rounded-2xl bg-surface-2 p-3 text-sm">Customer display code: <b className="font-display text-lg tracking-widest">{deviceId.slice(0, 8)}</b><div className="text-xs text-muted">Pair a screen as “Customer display” and enter this code on it.</div></div>}
          <Button variant="ghost" icon={<RefreshCw className="size-4" />} onClick={() => { void loadBoot(); void loadMenu(); void loadTables(); setModal(null) }}>Refresh</Button>
          {mode === 'staff' && <Button variant="ghost" icon={<UserRound className="size-4" />} onClick={lock}>Switch staff (lock)</Button>}
        </div>
      </Modal>}
    </ThemeRoot>
  )
}

function IncomingModal({ orders, money, onClose, onAccept, onReject }: { orders: Order[]; money: (n: number) => string; onClose: () => void; onAccept: (o: Order) => void; onReject: (o: Order) => void }) {
  return (
    <Modal open onClose={onClose} size="lg" title="Incoming orders" subtitle="QR and kiosk orders waiting for you. Accepting sends them to the kitchen and adds them to the table’s bill.">
      {orders.length ? <div className="grid gap-3">
        {orders.map((o) => (
          <div key={o.id} className="rounded-3xl border-2 border-warning/40 bg-surface p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div><div className="font-display text-2xl font-extrabold">#{o.number} <span className="text-base font-bold text-muted">{o.tableName ? `· Table ${o.tableName}` : `· ${o.type === 'takeaway' ? 'Takeaway' : 'Dine-in'}`}</span></div><div className="text-xs text-muted">{CHANNEL_LABELS[o.channel]} · {o.customerName ?? 'Guest'} · {minutesSince(o.createdAt)} min ago</div></div>
              <span className="font-display text-xl font-extrabold">{money(o.subtotal)}</span>
            </div>
            <ul className="my-3 grid gap-1 text-sm">{o.items.map((i) => <li key={i.id}><b>{i.qty}×</b> {i.name}{(i.modifiers.length > 0 || i.note) && <span className="text-muted"> — {[...i.modifiers.map((m) => m.name), i.note].filter(Boolean).join(', ')}</span>}</li>)}</ul>
            {o.note && <div className="mb-3 rounded-xl bg-warning-soft px-3 py-2 text-sm text-warning">📝 {o.note}</div>}
            <div className="grid grid-cols-2 gap-2"><Button variant="secondary" size="lg" onClick={() => onReject(o)}>Reject</Button><Button variant="success" size="lg" icon={<ChefHat className="size-5" />} onClick={() => onAccept(o)}>Accept</Button></div>
          </div>
        ))}
      </div> : <EmptyState icon={<Bell className="size-6" />} title="No waiting orders">New QR and kiosk orders ring here.</EmptyState>}
    </Modal>
  )
}

function BillsModal({ bills, current, money, onClose, onOpen, onAction }: { bills: Bill[]; current: Bill | null; money: (n: number) => string; onClose: () => void; onOpen: (b: Bill) => void; onAction: (a: 'merge' | 'move' | 'split' | 'cancel') => void }) {
  return (
    <Modal open onClose={onClose} size="lg" title="Open bills" subtitle={current ? `Selected: ${current.label}` : undefined}>
      {current && <div className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Button variant="secondary" icon={<Combine className="size-4" />} onClick={() => onAction('merge')}>Merge</Button>
        <Button variant="secondary" icon={<ArrowRightLeft className="size-4" />} onClick={() => onAction('move')} disabled={current.type !== 'dine_in'}>Move table</Button>
        <Button variant="secondary" icon={<Split className="size-4" />} onClick={() => onAction('split')}>Split</Button>
        <Button variant="secondary" className="!text-danger" icon={<Trash2 className="size-4" />} onClick={() => onAction('cancel')}>Cancel</Button>
      </div>}
      <div className="grid gap-2 sm:grid-cols-2">
        {bills.map((b) => (
          <button key={b.id} onClick={() => onOpen(b)} className={cx('rounded-2xl border-2 p-4 text-left transition', current?.id === b.id ? 'border-primary bg-primary-soft' : 'border-line hover:bg-surface-2')}>
            <div className="flex items-center justify-between"><span className="font-display text-lg font-extrabold">{b.label}</span><span className="font-bold tabular">{money(b.subtotal)}</span></div>
            <div className="mt-1 text-xs text-muted">{b.itemCount} items · {b.orders.length} orders · {minutesSince(b.openedAt)} min{b.orders.some((o) => o.status === 'pending') ? ' · waiting order' : ''}</div>
          </button>
        ))}
        {!bills.length && <EmptyState title="No open bills" />}
      </div>
    </Modal>
  )
}

function PickBillModal({ title, bills, money, onClose, onPick }: { title: string; bills: Bill[]; money: (n: number) => string; onClose: () => void; onPick: (b: Bill) => void }) {
  return (
    <Modal open onClose={onClose} title={title}>
      <div className="grid gap-2">{bills.map((b) => <button key={b.id} onClick={() => onPick(b)} className="flex justify-between rounded-2xl border border-line p-4 text-left hover:bg-surface-2"><span className="font-bold">{b.label}</span><span className="tabular">{money(b.subtotal)}</span></button>)}{!bills.length && <EmptyState title="No other open bills" />}</div>
    </Modal>
  )
}

function SplitModal({ bill, money, onClose, onSplit }: { bill: Bill; money: (n: number) => string; onClose: () => void; onSplit: (items: { orderItemId: string; qty: number }[]) => void }) {
  const lines = bill.orders.filter((o) => !['pending', 'rejected', 'cancelled'].includes(o.status)).flatMap((o) => o.items.filter((i) => i.qty > 0))
  const [pick, setPick] = useState<Record<string, number>>({})
  const total = lines.reduce((s, i) => s + (pick[i.id] ?? 0) * Number(i.unitPrice), 0)
  return (
    <Modal open onClose={onClose} size="lg" title={`Split ${bill.label}`} subtitle="Choose what moves to a new bill. Each bill is then paid on its own." footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button disabled={!Object.values(pick).some(Boolean)} onClick={() => onSplit(Object.entries(pick).filter(([, q]) => q > 0).map(([orderItemId, qty]) => ({ orderItemId, qty })))}>Split {money(total)}</Button></>}>
      <div className="grid gap-2">
        {lines.map((i) => (
          <div key={i.id} className="flex items-center gap-3 rounded-2xl border border-line px-3 py-2">
            <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{i.name}</span><span className="text-xs text-muted">{i.qty} × {money(Number(i.unitPrice))}</span></span>
            <div className="flex items-center gap-1 rounded-xl bg-surface-2 p-0.5">
              <button className="grid size-9 place-items-center rounded-lg" onClick={() => setPick((p) => ({ ...p, [i.id]: Math.max(0, (p[i.id] ?? 0) - 1) }))}><Minus className="size-4" /></button>
              <span className="w-8 text-center font-bold">{pick[i.id] ?? 0}</span>
              <button className="grid size-9 place-items-center rounded-lg" onClick={() => setPick((p) => ({ ...p, [i.id]: Math.min(i.qty, (p[i.id] ?? 0) + 1) }))}><Plus className="size-4" /></button>
            </div>
          </div>
        ))}
      </div>
    </Modal>
  )
}
