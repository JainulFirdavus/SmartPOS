/**
 * ESC/POS byte builder (ported from POS server/src/printer.js). No Node imports: the same code builds
 * receipts on the server (network/CUPS printers) and in the browser (Web Bluetooth / WebUSB printers).
 */
const ESC = 0x1b
const GS = 0x1d
const PAYMENT_LABELS: Record<string, string> = { cash: 'Cash', card: 'Card', qr: 'DuitNow QR', online: 'Online' }

/** Thermal printers use single-byte code pages; strip accents and anything non-ASCII so nothing prints as garbage. */
export const ascii = (s: unknown) =>
  String(s ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[  ]/g, ' ')
    .replace(/[^\x20-\x7e]/g, '')

const encode = (s: string) => {
  const out = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 0x7f
  return out
}

export class EscPos {
  cols: number
  private parts: Uint8Array[] = [new Uint8Array([ESC, 0x40])]
  constructor(width: 58 | 80 | number = 80) {
    this.cols = width === 58 ? 32 : 48
  }
  raw(...bytes: number[]) { this.parts.push(new Uint8Array(bytes)); return this }
  text(s: unknown) { this.parts.push(encode(ascii(s))); return this }
  line(s: unknown = '') { return this.text(s).raw(0x0a) }
  align(a: 'left' | 'center' | 'right') { return this.raw(ESC, 0x61, { left: 0, center: 1, right: 2 }[a]) }
  bold(on: boolean) { return this.raw(ESC, 0x45, on ? 1 : 0) }
  size(double: boolean) { return this.raw(GS, 0x21, double ? 0x11 : 0x00) }
  divider(ch = '-') { return this.line(ch.repeat(this.cols)) }
  pair(leftRaw: unknown, rightRaw: unknown) {
    let left = ascii(leftRaw)
    const right = ascii(rightRaw)
    const room = this.cols - right.length - 1
    while (left.length > room) {
      this.line(left.slice(0, this.cols))
      left = left.slice(this.cols)
    }
    return this.line(left + ' '.repeat(Math.max(1, this.cols - left.length - right.length)) + right)
  }
  wrap(raw: unknown) {
    const s = ascii(raw)
    for (let i = 0; i < s.length || i === 0; i += this.cols) this.line(s.slice(i, i + this.cols))
    return this
  }
  feed(lines = 1) { for (let i = 0; i < lines; i++) this.raw(0x0a); return this }
  cut() { return this.raw(0x0a, 0x0a, 0x0a, 0x0a, GS, 0x56, 0x42, 0x00) }
  build() {
    const total = this.parts.reduce((n, p) => n + p.length, 0)
    const out = new Uint8Array(total)
    let at = 0
    for (const p of this.parts) { out.set(p, at); at += p.length }
    return out
  }
}

/** Cash drawer pulse on the printer's DK port. Pin 0 = connector pin 2, pin 1 = pin 5. */
export const drawerKick = (pin = 0) => new Uint8Array([ESC, 0x70, pin ? 1 : 0, 0x19, 0xfa])

function moneyFormatter(currency: string) {
  try {
    const f = new Intl.NumberFormat(currency === 'MYR' ? 'en-MY' : 'en', { style: 'currency', currency })
    return (v: number) => ascii(f.format(Number(v) || 0))
  } catch {
    return (v: number) => (Number(v) || 0).toFixed(2)
  }
}

export type ReceiptStore = {
  storeName: string
  address?: string
  phone?: string
  taxLabel?: string
  taxNumber?: string
  receiptFooter?: string
  currency?: string
  paperWidth?: 58 | 80 | number
}

export type ReceiptInvoice = {
  number: string
  createdAt: string | Date
  cashierName?: string
  orderType: string
  tableName?: string | null
  orderNumbers?: string[]
  items: { name: string; qty: number; price: number; total: number; modifiers?: string[] }[]
  subtotal: number
  discount: number
  serviceCharge?: number
  taxRate: number
  taxLabel?: string
  tax: number
  rounding: number
  total: number
  paymentMethod: string
  paid: number
  change: number
  status: string
}

export function receiptBytes(invoice: ReceiptInvoice, store: ReceiptStore, opts: { kickDrawer?: boolean; drawerPin?: number } = {}) {
  const money = moneyFormatter(store.currency || 'MYR')
  const p = new EscPos(store.paperWidth ?? 80)
  if (opts.kickDrawer) p.raw(...drawerKick(opts.drawerPin))
  p.align('center').bold(true).size(true).wrap(store.storeName).size(false).bold(false)
  if (store.address) p.wrap(store.address)
  if (store.phone) p.line(`Tel: ${store.phone}`)
  if (store.taxNumber) p.line(`${store.taxLabel || 'SST'} Reg. No: ${store.taxNumber}`)
  p.align('left').divider()
  p.pair(invoice.number, new Date(invoice.createdAt).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' }))
  if (invoice.cashierName) p.line(`Cashier: ${invoice.cashierName}`)
  const type = invoice.orderType === 'dine_in' ? `DINE-IN  ${invoice.tableName ?? ''}` : invoice.orderType === 'delivery' ? 'DELIVERY' : 'TAKE AWAY'
  p.bold(true).line(type).bold(false)
  if (invoice.orderNumbers?.length) p.line(`Order: ${invoice.orderNumbers.join(', ')}`)
  p.divider()
  for (const it of invoice.items) {
    p.wrap(it.name)
    for (const m of it.modifiers ?? []) p.wrap(`  + ${m}`)
    p.pair(`  ${it.qty} x ${money(it.price)}`, money(it.total))
  }
  p.divider()
  p.pair('Subtotal', money(invoice.subtotal))
  if (invoice.discount > 0) p.pair('Discount', `-${money(invoice.discount)}`)
  if ((invoice.serviceCharge ?? 0) > 0) p.pair('Service charge', money(invoice.serviceCharge ?? 0))
  if (invoice.taxRate > 0) p.pair(`${invoice.taxLabel || 'Tax'} (${invoice.taxRate}%)`, money(invoice.tax))
  if (invoice.rounding) p.pair('Rounding', `${invoice.rounding > 0 ? '' : '-'}${money(Math.abs(invoice.rounding))}`)
  p.bold(true).size(true)
  p.cols = Math.floor(p.cols / 2)
  p.pair('TOTAL', money(invoice.total))
  p.cols *= 2
  p.size(false).bold(false)
  p.pair(`Paid (${PAYMENT_LABELS[invoice.paymentMethod] ?? invoice.paymentMethod})`, money(invoice.paid))
  if (invoice.change > 0) p.pair('Change', money(invoice.change))
  p.divider()
  if (invoice.status === 'void') p.align('center').bold(true).line('*** VOID ***').bold(false)
  if (store.receiptFooter) p.align('center').wrap(store.receiptFooter)
  return p.cut().build()
}

export type KitchenTicket = {
  number: string
  channel: string
  orderType: string
  tableName?: string | null
  customerName?: string | null
  note?: string | null
  createdAt: string | Date
  station?: string
  items: { name: string; qty: number; modifiers?: string[]; note?: string | null }[]
}

/** Kitchen order ticket: big order number and quantities, no prices. */
export function kitchenTicketBytes(t: KitchenTicket, paperWidth: 58 | 80 | number = 80) {
  const p = new EscPos(paperWidth)
  p.align('center').bold(true).size(true).line(`#${t.number}`).size(false)
  p.line(`${t.orderType === 'dine_in' ? `DINE-IN ${t.tableName ?? ''}` : t.orderType === 'delivery' ? 'DELIVERY' : 'TAKE AWAY'} - ${t.channel}`).bold(false)
  if (t.station) p.line(`[${t.station.toUpperCase()}]`)
  p.line(new Date(t.createdAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }))
  if (t.customerName) p.line(t.customerName)
  p.align('left').divider('=')
  for (const it of t.items) {
    p.bold(true).size(true)
    p.cols = Math.floor(p.cols / 2)
    p.wrap(`${it.qty} x ${it.name}`)
    p.cols *= 2
    p.size(false).bold(false)
    for (const m of it.modifiers ?? []) p.wrap(`   + ${m}`)
    if (it.note) p.wrap(`   ! ${it.note}`)
  }
  p.divider('=')
  if (t.note) p.bold(true).wrap(`NOTE: ${t.note}`).bold(false)
  return p.cut().build()
}

export function testPageBytes(storeName: string, paperWidth: 58 | 80 | number = 80, connection = '') {
  const p = new EscPos(paperWidth)
  p.align('center').bold(true).size(true).line('PRINTER TEST').size(false).bold(false)
  p.line(storeName)
  p.line(new Date().toLocaleString('en-GB'))
  p.divider('=')
  p.align('left').pair('Paper width', `${paperWidth} mm`)
  if (connection) p.pair('Connection', connection)
  p.line('0123456789'.repeat(Math.ceil(p.cols / 10)).slice(0, p.cols))
  p.divider('=')
  p.align('center').line('If you can read this, printing works.')
  return p.cut().build()
}
