import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  badRequest, callService, conflict, createDb, localDate, notFound, priceBill, publish, randomToken, round2, rooms, rowsToCamel, toCamel,
  type Channel, type OrderStatus, type OrderType, type PaymentMethod, type Tx,
} from '@rp/common'

export const db = createDb('orders')
export const MIGRATIONS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../migrations')

export type Settings = {
  merchant_id: string; store_name: string; address: string; phone: string; currency: string; timezone: string
  tax_rate: number; tax_label: string; tax_number: string; service_charge_rate: number; cash_rounding: boolean
  payment_methods: Record<string, boolean>; duitnow_qr_image: string; receipt_footer: string; ticker: string
  default_order_type: OrderType; qr_auto_accept: boolean; qr_require_name: boolean; qr_allow_takeaway: boolean
  kiosk_dine_in: boolean; kiosk_auto_accept: boolean; kiosk_quick_notes: string[]; kiosk_layout: Record<string, unknown>; pos_theme: string; pos_layout: Record<string, unknown>
  appearance: { admin: { style: string; mode: string; accent: string }; pos: { style: string; mode: string; accent: string } }
  kds: { colorBy: 'type' | 'channel' | 'station' | 'off'; itemFlow?: 'start_done' | 'done_only'; types: Record<string, string>; channels: Record<string, string>; stations?: { key: string; name: string; color: string }[] }
  printer: { mode: string; width: number; autoPrint: boolean; openDrawerOnCash: boolean; drawerPin: number; host: string; port: number; kitchenMode: string; kitchenHost: string; kitchenPort: number }
  loyalty: { enabled: boolean; pointsPerCurrency: number; redeemValue: number }
}

export async function getSettings(mid: string): Promise<Settings> {
  const s = await db.maybeOne<Settings>('SELECT * FROM settings WHERE merchant_id = $1', [mid])
  if (!s) throw notFound('Restaurant settings missing')
  return s
}

/** Rooms every order/bill event goes to: the restaurant (admin dashboards) and the outlet (its screens). */
export const scope = (mid: string, oid: string) => [rooms.merchant(mid), rooms.outlet(oid)]

export async function nextNumber(t: Tx, mid: string, key: string) {
  const row = await t.one<{ seq: number }>('INSERT INTO counters (merchant_id, key, seq) VALUES ($1,$2,1) ON CONFLICT (merchant_id, key) DO UPDATE SET seq = counters.seq + 1 RETURNING seq', [mid, key])
  return row.seq
}

const PREFIX: Record<Channel, string> = { POS: 'A', QR: 'Q', KIOSK: 'K', MOBILE: 'M' }

export async function nextOrderNumber(t: Tx, mid: string, channel: Channel, tz: string) {
  const day = localDate(tz).replace(/-/g, '')
  const seq = await nextNumber(t, mid, `order-${day}`)
  return `${PREFIX[channel]}${String(seq).padStart(3, '0')}`
}

export async function nextInvoiceNumber(t: Tx, mid: string, tz: string) {
  const day = localDate(tz).replace(/-/g, '')
  const seq = await nextNumber(t, mid, `inv-${day}`)
  return `INV-${day}-${String(seq).padStart(4, '0')}`
}

export type LineInput = { itemId?: string; qty: number; modifierIds?: string[]; note?: string | null; custom?: boolean; name?: string; price?: number }
export type ResolvedLine = { itemId: string | null; name: string; categoryId: string | null; qty: number; basePrice: number; unitPrice: number; modifiers: { id: string; name: string; priceDelta: number }[]; total: number; cost: number; station: string; trackStock: boolean; note: string | null; custom: boolean }

/** Prices lines through the catalog; POS staff may also add custom (open-price) lines. */
export async function resolveLines(mid: string, channel: Channel, lines: LineInput[], allowCustom: boolean): Promise<ResolvedLine[]> {
  if (!lines.length) throw badRequest('The order is empty')
  const catalogLines = lines.filter((l) => !l.custom)
  const customLines = lines.filter((l) => l.custom)
  if (customLines.length && !allowCustom) throw badRequest('Custom items are only allowed on the POS')
  const resolved = catalogLines.length
    ? (await callService<{ lines: Omit<ResolvedLine, 'custom'>[] }>('catalog', '/internal/resolve', { body: { merchantId: mid, channel, lines: catalogLines.map((l) => ({ itemId: l.itemId, qty: l.qty, modifierIds: l.modifierIds ?? [], note: l.note ?? null })) } })).lines.map((l) => ({ ...l, custom: false }))
    : []
  for (const c of customLines) {
    const name = String(c.name ?? '').trim()
    const price = Number(c.price)
    if (!name || name.length > 80 || !(price > 0) || price > 1_000_000) throw badRequest('Custom items need a name and a price')
    resolved.push({ itemId: null, name, categoryId: null, qty: c.qty, basePrice: round2(price), unitPrice: round2(price), modifiers: [], total: round2(price * c.qty), cost: 0, station: 'kitchen', trackStock: false, note: c.note ?? null, custom: true })
  }
  return resolved
}

const stockLines = (lines: { itemId: string | null; qty: number; trackStock: boolean }[]) => lines.filter((l) => l.itemId && l.trackStock && l.qty > 0).map((l) => ({ itemId: l.itemId!, qty: l.qty }))

export async function reserveStock(mid: string, lines: { itemId: string | null; qty: number; trackStock: boolean }[]) {
  const s = stockLines(lines)
  if (s.length) await callService('catalog', '/internal/stock/reserve', { body: { merchantId: mid, lines: s } })
}
export async function releaseStock(mid: string, lines: { itemId: string | null; qty: number; trackStock: boolean }[]) {
  const s = stockLines(lines)
  if (s.length) await callService('catalog', '/internal/stock/release', { body: { merchantId: mid, lines: s } }).catch((e) => console.error('[orders] stock release failed', e.message))
}

/** The open (non-split) bill of a table, created if needed. Must run inside a transaction. */
export async function openBillForTable(t: Tx, mid: string, oid: string, tableId: string, openedBy: string, guests = 1) {
  const existing = await t.maybeOne('SELECT * FROM bills WHERE table_id = $1 AND status = $2 AND NOT is_split FOR UPDATE', [tableId, 'open'])
  if (existing) return existing
  const table = await t.maybeOne('SELECT * FROM tables WHERE id = $1 AND merchant_id = $2', [tableId, mid])
  if (!table) throw notFound('Table not found')
  const created = await t.maybeOne("INSERT INTO bills (merchant_id, outlet_id, table_id, label, type, guests, opened_by) VALUES ($1,$2,$3,$4,'dine_in',$5,$6) ON CONFLICT DO NOTHING RETURNING *", [mid, table.outlet_id ?? oid, tableId, table.name, guests, openedBy])
  if (created) return created
  // Another screen opened the table's bill at the same moment.
  const raced = await t.maybeOne("SELECT * FROM bills WHERE table_id = $1 AND status = 'open' AND NOT is_split FOR UPDATE", [tableId])
  if (!raced) throw conflict('The table changed meanwhile, please try again')
  return raced
}

export type CreateOrderInput = {
  mid: string
  oid: string
  channel: Channel
  type: OrderType
  tableId?: string | null
  billId?: string | null
  lines: ResolvedLine[]
  customerName?: string | null
  customerPhone?: string | null
  note?: string | null
  deviceId?: string | null
  createdBy: string
  accept: boolean
  guests?: number
}

/**
 * Creates an order. Accepted orders take stock now and join a bill (the table's open bill, a given bill, or a new
 * takeaway bill). Pending orders (QR / kiosk waiting for staff) join a bill when accepted.
 */
export async function createOrder(input: CreateOrderInput) {
  const settings = await getSettings(input.mid)
  if (input.accept) await reserveStock(input.mid, input.lines)
  try {
    const result = await db.tx(async (t) => {
      let table: any = null
      if (input.tableId) {
        table = await t.maybeOne('SELECT * FROM tables WHERE id = $1 AND merchant_id = $2 AND is_active', [input.tableId, input.mid])
        if (!table) throw notFound('Table not found')
      }
      const number = await nextOrderNumber(t, input.mid, input.channel, settings.timezone)
      let bill: any = null
      if (input.accept) bill = await attachBill(t, input, number, table)
      const subtotal = round2(input.lines.reduce((s, l) => s + l.total, 0))
      const customerId = input.customerPhone ? await upsertCustomer(t, input.mid, input.customerName ?? '', input.customerPhone) : null
      const order = await t.one(
        `INSERT INTO orders (merchant_id, outlet_id, bill_id, number, channel, type, table_id, table_name, status, customer_name, customer_phone, customer_id, note, subtotal, tracking_token, device_id, created_by, stock_reserved, accepted_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19) RETURNING *`,
        [input.mid, table?.outlet_id ?? input.oid, bill?.id ?? null, number, input.channel, input.type, table?.id ?? null, table?.name ?? null, input.accept ? 'accepted' : 'pending', input.customerName ?? null, input.customerPhone ?? null, customerId, input.note ?? null, subtotal, randomToken(12), input.deviceId ?? null, input.createdBy, input.accept, input.accept ? new Date() : null],
      )
      await insertItems(t, input.mid, order.id, input.lines)
      if (bill) await t.query('UPDATE bills SET version = version + 1 WHERE id = $1', [bill.id])
      return order
    })
    const full = await orderWithItems(result.id)
    await publish('order.created', { merchantId: input.mid, order: full }, [...scope(input.mid, full.outletId), rooms.track(full.trackingToken)])
    if (full.billId) await billChanged(input.mid, full.outletId, full.billId)
    return full
  } catch (err) {
    if (input.accept) await releaseStock(input.mid, input.lines)
    throw err
  }
}

async function attachBill(t: Tx, input: Pick<CreateOrderInput, 'mid' | 'oid' | 'type' | 'billId' | 'createdBy' | 'guests'>, number: string, table: any) {
  if (input.billId) {
    const bill = await t.maybeOne("SELECT * FROM bills WHERE id = $1 AND merchant_id = $2 AND status = 'open' FOR UPDATE", [input.billId, input.mid])
    if (!bill) throw conflict('This bill is already closed')
    return bill
  }
  if (table && input.type === 'dine_in') return openBillForTable(t, input.mid, input.oid, table.id, input.createdBy, input.guests ?? 1)
  return t.one('INSERT INTO bills (merchant_id, outlet_id, label, type, opened_by) VALUES ($1,$2,$3,$4,$5) RETURNING *', [input.mid, table?.outlet_id ?? input.oid, `${input.type === 'delivery' ? 'Delivery' : 'Takeaway'} #${number}`, input.type, input.createdBy])
}

async function insertItems(t: Tx, mid: string, orderId: string, lines: ResolvedLine[]) {
  for (const l of lines) {
    await t.query(
      'INSERT INTO order_items (order_id, merchant_id, item_id, name, category_id, qty, base_price, unit_price, modifiers, total, cost, station, note, track_stock, custom) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)',
      [orderId, mid, l.itemId, l.name, l.categoryId, l.qty, l.basePrice, l.unitPrice, JSON.stringify(l.modifiers), l.total, l.cost, l.station, l.note, l.trackStock, l.custom],
    )
  }
}

export async function upsertCustomer(t: Tx, mid: string, name: string, phoneRaw: string) {
  const phone = phoneRaw.replace(/[^\d+]/g, '').slice(0, 20)
  if (phone.length < 6) return null
  const row = await t.one('INSERT INTO customers (merchant_id, name, phone) VALUES ($1,$2,$3) ON CONFLICT (merchant_id, phone) DO UPDATE SET name = CASE WHEN excluded.name <> \'\' THEN excluded.name ELSE customers.name END RETURNING id', [mid, name.trim().slice(0, 80), phone])
  return row.id as string
}

export async function orderWithItems(orderId: string) {
  const order = await db.maybeOne('SELECT * FROM orders WHERE id = $1', [orderId])
  if (!order) throw notFound('Order not found')
  const items = await db.query('SELECT * FROM order_items WHERE order_id = $1 ORDER BY created_at, name', [orderId])
  return { ...toCamel(order), items: rowsToCamel(items) } as Record<string, any> & { id: string; outletId: string; billId: string | null; trackingToken: string; status: OrderStatus; items: any[] }
}

export async function ordersWithItems(where: string, params: unknown[], orderBy = 'o.created_at') {
  const orders = await db.query(`SELECT o.* FROM orders o WHERE ${where} ORDER BY ${orderBy}`, params)
  if (!orders.length) return []
  const items = await db.query('SELECT * FROM order_items WHERE order_id = ANY($1::uuid[]) ORDER BY created_at, name', [orders.map((o) => o.id)])
  const byOrder = new Map<string, any[]>()
  for (const it of items) byOrder.set(it.order_id, [...(byOrder.get(it.order_id) ?? []), toCamel(it)])
  return orders.map((o) => ({ ...toCamel(o), items: byOrder.get(o.id) ?? [] }))
}

const BILLABLE: OrderStatus[] = ['accepted', 'preparing', 'ready', 'served', 'completed']

export async function billDetail(billId: string) {
  const bill = await db.maybeOne('SELECT b.*, c.name AS customer_name, c.phone AS customer_phone, c.points AS customer_points FROM bills b LEFT JOIN customers c ON c.id = b.customer_id WHERE b.id = $1', [billId])
  if (!bill) throw notFound('Bill not found')
  const orders = await ordersWithItems('o.bill_id = $1', [billId])
  const billable = orders.filter((o) => BILLABLE.includes(o.status))
  const subtotal = round2(billable.reduce((s, o) => s + o.items.reduce((x: number, i: any) => x + Number(i.total), 0), 0))
  const count = billable.reduce((s, o) => s + o.items.reduce((x: number, i: any) => x + i.qty, 0), 0)
  return { ...toCamel(bill), orders, subtotal, itemCount: count }
}

export async function billChanged(mid: string, oid: string, billId: string) {
  const bill = await billDetail(billId).catch(() => null)
  await publish('bill.changed', { merchantId: mid, billId, bill }, scope(mid, oid))
}

/** Accept a pending QR / kiosk order: take stock, join the table's bill (or a new takeaway bill). */
export async function acceptOrder(mid: string, orderId: string, by: string) {
  const order = await db.maybeOne('SELECT * FROM orders WHERE id = $1 AND merchant_id = $2', [orderId, mid])
  if (!order) throw notFound('Order not found')
  if (order.status !== 'pending') throw conflict(`This order is already ${order.status}`)
  const items = await db.query('SELECT * FROM order_items WHERE order_id = $1', [orderId])
  const lines = items.map((i) => ({ itemId: i.item_id, qty: i.qty, trackStock: i.track_stock }))
  await reserveStock(mid, lines)
  try {
    await db.tx(async (t) => {
      const locked = await t.maybeOne("SELECT * FROM orders WHERE id = $1 AND status = 'pending' FOR UPDATE", [orderId])
      if (!locked) throw conflict('This order was already handled on another screen')
      const table = locked.table_id ? await t.maybeOne('SELECT * FROM tables WHERE id = $1', [locked.table_id]) : null
      const bill = await attachBill(t, { mid, oid: locked.outlet_id, type: locked.type, createdBy: by, billId: null }, locked.number, table)
      await t.query("UPDATE orders SET status = 'accepted', bill_id = $2, accepted_at = now(), stock_reserved = true, updated_at = now(), created_by = COALESCE(created_by, $3) WHERE id = $1", [orderId, bill.id, by])
      if (locked.customer_id && !bill.customer_id) await t.query('UPDATE bills SET customer_id = $2 WHERE id = $1', [bill.id, locked.customer_id])
      await t.query('UPDATE bills SET version = version + 1 WHERE id = $1', [bill.id])
    })
  } catch (err) {
    await releaseStock(mid, lines)
    throw err
  }
  return orderUpdated(mid, orderId, 'order.accepted')
}

export async function orderUpdated(mid: string, orderId: string, type = 'order.updated') {
  const full = await orderWithItems(orderId)
  await publish(type, { merchantId: mid, order: full }, [...scope(mid, full.outletId), rooms.track(full.trackingToken)])
  if (full.billId) await billChanged(mid, full.outletId, full.billId)
  return full
}

const NEXT: Partial<Record<OrderStatus, OrderStatus[]>> = {
  accepted: ['preparing', 'ready', 'served', 'completed', 'cancelled'],
  preparing: ['ready', 'served', 'completed', 'cancelled'],
  ready: ['served', 'completed', 'preparing'],
  served: ['completed', 'ready'],
  completed: ['served'],
}

export async function setOrderStatus(mid: string, orderId: string, status: OrderStatus, by: string, reason?: string) {
  const order = await db.maybeOne('SELECT * FROM orders WHERE id = $1 AND merchant_id = $2', [orderId, mid])
  if (!order) throw notFound('Order not found')
  if (order.status === status) return orderWithItems(orderId)
  if (status === 'rejected' || (status === 'cancelled' && order.status === 'pending')) {
    if (order.status !== 'pending') throw conflict('Only waiting orders can be rejected')
    await db.query("UPDATE orders SET status = $2, reject_reason = $3, updated_at = now() WHERE id = $1 AND status = 'pending'", [orderId, status, reason ?? null])
    return orderUpdated(mid, orderId, 'order.rejected')
  }
  if (!NEXT[order.status as OrderStatus]?.includes(status)) throw conflict(`Cannot move an order from ${order.status} to ${status}`)
  if (status === 'cancelled') {
    const items = await db.query('SELECT * FROM order_items WHERE order_id = $1', [orderId])
    await db.query("UPDATE orders SET status = 'cancelled', reject_reason = $2, updated_at = now() WHERE id = $1", [orderId, reason ?? `Cancelled by ${by}`])
    if (order.stock_reserved) await releaseStock(mid, items.map((i) => ({ itemId: i.item_id, qty: i.qty, trackStock: i.track_stock })))
    return orderUpdated(mid, orderId, 'order.cancelled')
  }
  const stamp = status === 'ready' ? ', ready_at = now()' : status === 'served' ? ', served_at = now()' : status === 'completed' ? ', completed_at = now()' : ''
  await db.query(`UPDATE orders SET status = $2, updated_at = now()${stamp} WHERE id = $1`, [orderId, status])
  // Bumping a whole order finishes any item not tapped yet (timed now, by whoever bumped); a recall reopens them.
  if (status === 'ready' || status === 'served' || status === 'completed') await db.query('UPDATE order_items SET kds_done = true, kds_done_at = COALESCE(kds_done_at, now()), kds_done_by = COALESCE(kds_done_by, $2) WHERE order_id = $1', [orderId, by])
  if (status === 'preparing') await db.query('UPDATE order_items SET kds_done = false, kds_done_at = NULL, kds_done_by = NULL WHERE order_id = $1', [orderId])
  if (status === 'preparing' || status === 'ready') await db.query('UPDATE orders SET kitchen_started_at = COALESCE(kitchen_started_at, now()) WHERE id = $1', [orderId])
  return orderUpdated(mid, orderId, status === 'ready' ? 'order.ready' : 'order.updated')
}

export type CheckoutInput = { discount?: number; paymentMethod: PaymentMethod; paid?: number; version?: number; customerPhone?: string | null; customerName?: string | null; redeemPoints?: number }

/** Pays a bill: prices it from its billable orders, writes the invoice and closes the bill (ported from POS tabs checkout). */
export async function checkoutBill(mid: string, billId: string, input: CheckoutInput, cashier: { id: string | null; name: string }, hasCrm: boolean) {
  const settings = await getSettings(mid)
  if (!settings.payment_methods[input.paymentMethod]) throw badRequest('This payment method is turned off in settings')
  const detail = await billDetail(billId)
  if (detail.merchantId !== mid) throw notFound('Bill not found')
  if (detail.status !== 'open') throw conflict('This bill is already closed')
  if (input.version !== undefined && input.version !== detail.version) throw conflict('The bill changed meanwhile. Please review it and pay again.')
  if (detail.orders.some((o: any) => o.status === 'pending')) throw conflict('Accept or reject the waiting orders on this bill first')
  const billable = detail.orders.filter((o: any) => BILLABLE.includes(o.status))
  if (!billable.length || detail.subtotal <= 0) throw badRequest('This bill has nothing to pay. Cancel it instead.')

  // Merge identical lines from separate rounds into one invoice line.
  const lines = new Map<string, { name: string; qty: number; price: number; total: number; cost: number; modifiers: string[]; itemId: string | null; categoryId: string | null }>()
  for (const o of billable) for (const i of o.items) {
    if (i.qty <= 0) continue
    const mods = (i.modifiers ?? []).map((m: any) => m.name)
    const key = `${i.itemId ?? `c:${i.name}`}:${i.unitPrice}:${mods.join('|')}`
    const line = lines.get(key)
    if (line) { line.qty += i.qty; line.total = round2(line.price * line.qty); line.cost = round2(line.cost + Number(i.cost) * i.qty) }
    else lines.set(key, { name: i.name, qty: i.qty, price: Number(i.unitPrice), total: round2(Number(i.unitPrice) * i.qty), cost: round2(Number(i.cost) * i.qty), modifiers: mods, itemId: i.itemId, categoryId: i.categoryId })
  }
  const items = [...lines.values()]

  let customerId: string | null = detail.customerId ?? null
  let redeem = 0
  const invoice = await db.tx(async (t) => {
    if (hasCrm && input.customerPhone) customerId = await upsertCustomer(t, mid, input.customerName ?? '', input.customerPhone)
    let discount = Number(input.discount) || 0
    if (hasCrm && customerId && input.redeemPoints && settings.loyalty.enabled) {
      const c = await t.one('SELECT points FROM customers WHERE id = $1 FOR UPDATE', [customerId])
      const pts = Math.min(Math.floor(input.redeemPoints), c.points)
      redeem = pts
      discount = round2(discount + pts * settings.loyalty.redeemValue)
    }
    const pricing = priceBill(detail.subtotal, { discount, paymentMethod: input.paymentMethod, paid: input.paid }, { taxRate: Number(settings.tax_rate), taxLabel: settings.tax_label, serviceChargeRate: Number(settings.service_charge_rate), cashRounding: settings.cash_rounding })
    if (pricing.paid < pricing.total) throw badRequest('Paid amount is less than the total')
    const locked = await t.maybeOne("UPDATE bills SET status = 'closed', closed_at = now(), closed_by = $3, version = version + 1 WHERE id = $1 AND status = 'open' AND version = $2 RETURNING *", [billId, detail.version, cashier.name])
    if (!locked) throw conflict('The bill changed meanwhile. Please review it and pay again.')
    const number = await nextInvoiceNumber(t, mid, settings.timezone)
    const points = hasCrm && customerId && settings.loyalty.enabled ? Math.floor(pricing.total * settings.loyalty.pointsPerCurrency) : 0
    const inv = await t.one(
      `INSERT INTO invoices (merchant_id, outlet_id, number, bill_id, order_type, table_name, order_numbers, channels, items, subtotal, discount, service_charge, tax_rate, tax_label, tax, rounding, total, cost, payment_method, paid, change, cashier_id, cashier_name, customer_id, points_earned)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25) RETURNING *`,
      [mid, detail.outletId, number, billId, detail.type, detail.type === 'dine_in' ? detail.label : null, billable.map((o: any) => o.number), [...new Set(billable.map((o: any) => o.channel))], JSON.stringify(items), pricing.subtotal, pricing.discount, pricing.serviceCharge, pricing.taxRate, pricing.taxLabel, pricing.tax, pricing.rounding, pricing.total, round2(items.reduce((s, i) => s + i.cost, 0)), pricing.paymentMethod, pricing.paid, pricing.change, cashier.id, cashier.name, customerId, points],
    )
    await t.query('UPDATE bills SET invoice_id = $2, customer_id = COALESCE(customer_id, $3) WHERE id = $1', [billId, inv.id, customerId])
    await t.query("UPDATE orders SET status = 'completed', completed_at = now(), updated_at = now() WHERE bill_id = $1 AND status IN ('served')", [billId])
    if (customerId) await t.query('UPDATE customers SET points = points - $2 + $3, visits = visits + 1, total_spent = total_spent + $4, last_visit_at = now() WHERE id = $1', [customerId, redeem, points, pricing.total])
    return inv
  })
  await publish('invoice.created', { merchantId: mid, invoiceId: invoice.id, total: Number(invoice.total), number: invoice.number }, scope(mid, detail.outletId))
  await billChanged(mid, detail.outletId, billId)
  for (const o of billable) await publish('order.updated', { merchantId: mid, order: { ...o, billPaid: true } }, [rooms.track(o.trackingToken)])
  return toCamel(invoice)
}
