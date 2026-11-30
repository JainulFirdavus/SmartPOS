import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ascii, kitchenTicketBytes, receiptBytes } from '../src/escpos'

const text = (b: Uint8Array) => String.fromCharCode(...b)

test('receipt contains store, lines, totals and a cut command', () => {
  const bytes = receiptBytes(
    { number: 'INV-1', createdAt: new Date(), orderType: 'dine_in', tableName: 'T5', items: [{ name: 'Roti Canai', qty: 2, price: 1.9, total: 3.8, modifiers: ['Kuah banjir'] }], subtotal: 3.8, discount: 0, taxRate: 6, taxLabel: 'SST', tax: 0.23, rounding: -0.03, total: 4, paymentMethod: 'cash', paid: 5, change: 1, status: 'paid' },
    { storeName: 'Mamu Heritage', currency: 'MYR', paperWidth: 58 },
    { kickDrawer: true },
  )
  const t = text(bytes)
  assert.match(t, /Mamu Heritage/)
  assert.match(t, /DINE-IN  T5/)
  assert.match(t, /Roti Canai/)
  assert.match(t, /\+ Kuah banjir/)
  assert.match(t, /SST \(6%\)/)
  assert.deepEqual([...bytes.slice(-4)], [0x1d, 0x56, 0x42, 0x00])
  assert.deepEqual([...bytes.slice(2, 4)], [0x1b, 0x70]) // drawer kick right after init
})

test('kitchen ticket shows the order number and quantities without prices', () => {
  const t = text(kitchenTicketBytes({ number: 'Q003', channel: 'QR', orderType: 'dine_in', tableName: 'T5', createdAt: new Date(), note: 'Extra kuah', items: [{ name: 'Roti Canai', qty: 3 }] }))
  assert.match(t, /#Q003/)
  assert.match(t, /3 x Roti Canai/)
  assert.match(t, /NOTE: Extra kuah/)
  assert.doesNotMatch(t, /RM/)
})

test('non-ASCII text is made printable', () => {
  assert.equal(ascii('Café 🍛 Teh'), 'Cafe  Teh')
})
