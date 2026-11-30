import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_PLANS, FEATURE_KEYS, hasFeature, withinLimit, UNLIMITED } from '../src/features'

test('plans are cumulative: every Lite feature is in Standard, every Standard feature in Premium', () => {
  const [lite, standard, premium] = DEFAULT_PLANS
  for (const f of lite.features) assert.ok(standard.features.includes(f), `standard misses ${f}`)
  for (const f of standard.features) assert.ok(premium.features.includes(f), `premium misses ${f}`)
  assert.ok(premium.highlight)
})

test('QR ordering, kiosk and KDS are gated by plan', () => {
  const [lite, standard, premium] = DEFAULT_PLANS
  assert.ok(!lite.features.includes('qr_ordering'))
  assert.ok(standard.features.includes('qr_ordering'))
  assert.ok(!standard.features.includes('kiosk'))
  assert.ok(premium.features.includes('kiosk') && premium.features.includes('kds'))
  for (const p of DEFAULT_PLANS) for (const f of p.features) assert.ok(FEATURE_KEYS.includes(f))
})

test('entitlement helpers respect active status and unlimited limits', () => {
  assert.equal(hasFeature({ active: false, features: ['pos'] }, 'pos'), false)
  assert.equal(hasFeature({ active: true, features: ['pos'] }, 'pos'), true)
  assert.equal(withinLimit(1, 1), false)
  assert.equal(withinLimit(1, 0), true)
  assert.equal(withinLimit(UNLIMITED, 999), true)
})
