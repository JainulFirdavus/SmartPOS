import { test } from 'node:test'
import assert from 'node:assert/strict'
import { priceBill, round2, roundTo5Sen } from '../src/money'

const settings = { taxRate: 6, taxLabel: 'SST', serviceChargeRate: 0, cashRounding: true }

test('cash bills round to the nearest 5 sen, card bills are exact', () => {
  const cash = priceBill(6.3, { paymentMethod: 'cash', paid: 10 }, settings)
  assert.equal(cash.tax, 0.38)
  assert.equal(cash.total, 6.7)
  assert.equal(cash.rounding, 0.02)
  assert.equal(cash.change, 3.3)
  const card = priceBill(6.3, { paymentMethod: 'card' }, settings)
  assert.equal(card.total, 6.68)
  assert.equal(card.rounding, 0)
  assert.equal(card.paid, 6.68)
})

test('discount is capped at the subtotal and applied before service charge and tax', () => {
  const p = priceBill(100, { paymentMethod: 'card', discount: 10 }, { ...settings, serviceChargeRate: 10 })
  assert.equal(p.discount, 10)
  assert.equal(p.serviceCharge, 9)
  assert.equal(p.tax, 5.94)
  assert.equal(p.total, 104.94)
  assert.equal(priceBill(20, { paymentMethod: 'card', discount: 50 }, settings).discount, 20)
})

test('5 sen rounding follows Bank Negara rules', () => {
  assert.equal(roundTo5Sen(1.01), 1)
  assert.equal(roundTo5Sen(1.02), 1)
  assert.equal(roundTo5Sen(1.03), 1.05)
  assert.equal(roundTo5Sen(1.07), 1.05)
  assert.equal(roundTo5Sen(1.08), 1.1)
  assert.equal(round2(0.1 + 0.2), 0.3)
})
