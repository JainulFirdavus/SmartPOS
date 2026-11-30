'use client'

import { money } from '@/lib/format'
import { PAYMENT_LABEL } from '@/lib/orders'

export type InvoiceView = {
  id: string; number: string; createdAt: string; cashierName: string | null; orderType: string; tableName: string | null; orderNumbers: string[]
  items: { name: string; qty: number; price: number; total: number; modifiers?: string[] }[]
  subtotal: number; discount: number; serviceCharge: number; taxRate: number; taxLabel: string; tax: number; rounding: number; total: number
  paymentMethod: string; paid: number; change: number; status: string; pointsEarned?: number; voidReason?: string | null
}
export type StoreView = { storeName: string; address?: string; phone?: string; taxLabel?: string; taxNumber?: string; receiptFooter?: string; currency?: string; paperWidth?: number }

/** On-screen receipt that also prints on 58/80 mm paper through the browser (inside .print-area). */
export function Receipt({ invoice, store, className = '' }: { invoice: InvoiceView; store: StoreView; className?: string }) {
  const m = (n: number) => money(n, store.currency)
  return (
    <div className={`receipt print-area mx-auto w-full max-w-[320px] rounded-xl p-4 shadow-sm ${className}`} style={{ ['--paper' as string]: `${store.paperWidth ?? 80}mm` }}>
      <div className="text-center">
        <div style={{ fontWeight: 800, fontSize: 15 }}>{store.storeName}</div>
        {store.address && <div>{store.address}</div>}
        {store.phone && <div>Tel: {store.phone}</div>}
        {store.taxNumber && <div>{store.taxLabel || 'SST'} Reg. No: {store.taxNumber}</div>}
      </div>
      <hr />
      <div className="row"><span>{invoice.number}</span><span>{new Date(invoice.createdAt).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' })}</span></div>
      {invoice.cashierName && <div>Cashier: {invoice.cashierName}</div>}
      <div style={{ fontWeight: 700 }}>{invoice.orderType === 'dine_in' ? `DINE-IN ${invoice.tableName ?? ''}` : invoice.orderType === 'delivery' ? 'DELIVERY' : 'TAKE AWAY'}</div>
      {invoice.orderNumbers?.length > 0 && <div>Order: {invoice.orderNumbers.join(', ')}</div>}
      <hr />
      {invoice.items.map((it, i) => (
        <div key={i} style={{ marginBottom: 3 }}>
          <div>{it.name}</div>
          {it.modifiers?.map((mod) => <div key={mod} style={{ paddingLeft: 10, color: '#555' }}>+ {mod}</div>)}
          <div className="row"><span style={{ paddingLeft: 10 }}>{it.qty} x {m(it.price)}</span><span>{m(it.total)}</span></div>
        </div>
      ))}
      <hr />
      <div className="row"><span>Subtotal</span><span>{m(invoice.subtotal)}</span></div>
      {invoice.discount > 0 && <div className="row"><span>Discount</span><span>-{m(invoice.discount)}</span></div>}
      {invoice.serviceCharge > 0 && <div className="row"><span>Service charge</span><span>{m(invoice.serviceCharge)}</span></div>}
      {invoice.taxRate > 0 && <div className="row"><span>{invoice.taxLabel} ({invoice.taxRate}%)</span><span>{m(invoice.tax)}</span></div>}
      {invoice.rounding !== 0 && <div className="row"><span>Rounding</span><span>{m(invoice.rounding)}</span></div>}
      <div className="row" style={{ fontWeight: 800, fontSize: 16, margin: '4px 0' }}><span>TOTAL</span><span>{m(invoice.total)}</span></div>
      <div className="row"><span>Paid ({PAYMENT_LABEL[invoice.paymentMethod] ?? invoice.paymentMethod})</span><span>{m(invoice.paid)}</span></div>
      {invoice.change > 0 && <div className="row"><span>Change</span><span>{m(invoice.change)}</span></div>}
      {(invoice.pointsEarned ?? 0) > 0 && <div className="row"><span>Points earned</span><span>{invoice.pointsEarned}</span></div>}
      <hr />
      {invoice.status === 'void' && <div className="text-center" style={{ fontWeight: 800 }}>*** VOID ***{invoice.voidReason ? ` (${invoice.voidReason})` : ''}</div>}
      {store.receiptFooter && <div className="text-center">{store.receiptFooter}</div>}
    </div>
  )
}
