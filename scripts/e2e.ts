/**
 * End-to-end check against the running app (npm run dev): exercises the main flow through the API gateway.
 *   guest QR order → POS accept → kitchen ready → guest sees "ready" → cash checkout → invoice in reports
 *   + plan gating (Lite cannot pair a kiosk) and a takeaway quick sale.
 * Usage: npm run test:e2e   (uses the demo logins from .env)
 */
import assert from 'node:assert/strict'
import { env } from '@rp/common'

const G = `http://127.0.0.1:${env.port('gateway')}/api`
let failures = 0

async function call<T = any>(path: string, opts: { method?: string; body?: unknown; token?: string; expect?: number } = {}): Promise<T> {
  const res = await fetch(`${G}${path}`, {
    method: opts.method ?? (opts.body === undefined ? 'GET' : 'POST'),
    headers: { ...(opts.body !== undefined && { 'content-type': 'application/json' }), ...(opts.token && { authorization: `Bearer ${opts.token}` }) },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  })
  const data = (await res.json().catch(() => null)) as any
  const want = opts.expect ?? 200
  if (want === 200 ? !res.ok : res.status !== want) throw new Error(`${opts.method ?? 'GET'} ${path} → ${res.status} ${data?.error ?? ''}`)
  return data as T
}

async function step(name: string, fn: () => Promise<void>) {
  try {
    await fn()
    console.log(`  ✓ ${name}`)
  } catch (err) {
    failures++
    console.log(`  ✗ ${name}\n      ${(err as Error).message}`)
  }
}

const health = await call('/health').catch(() => null)
if (!health?.ok) {
  console.error('The app is not running. Start it with: npm run dev')
  process.exit(1)
}

console.log('End-to-end flow')
const owner = (await call('/identity/auth/login', { body: { email: env.str('SEED_OWNER_EMAIL', 'owner@mamu.test'), password: env.str('SEED_OWNER_PASSWORD', 'Owner@2026') } })).token
const outletId = (await call('/identity/outlets', { token: owner }))[0].id
const tables = await call<any[]>('/orders/tables', { token: owner })
const table = tables.find((t) => !t.billId) ?? tables[0]
const menu = await call('/catalog/public/menu/nasi-kandar-mamu-heritage')
const simple = menu.categories.flatMap((c: any) => c.items).find((i: any) => !i.modifierGroupIds.length && i.isAvailable)
let pos = ''
let order: any
let tracking = ''

await step('pair a POS and sign in with the cashier PIN', async () => {
  const code = (await call('/identity/pairing-codes', { token: owner, body: { type: 'POS', name: 'E2E POS', outletId } })).code
  const device = (await call('/identity/devices/pair', { body: { code } })).token
  pos = (await call('/identity/auth/pin', { token: device, body: { pin: env.str('SEED_CASHIER_PIN', '1234') } })).token
  assert.ok(pos)
})

await step('guest places a QR order from the table', async () => {
  const r = await call(`/orders/public/tables/${table.qrToken}/orders`, { body: { lines: [{ itemId: simple.id, qty: 2 }], customerName: 'E2E guest' }, expect: 201 })
  tracking = r.trackingToken
  assert.equal(r.status, 'pending')
})

await step('POS sees and accepts it', async () => {
  const boot = await call('/orders/pos/bootstrap', { token: pos })
  order = boot.pendingOrders.find((o: any) => o.trackingToken === tracking)
  assert.ok(order, 'order not in POS pending list')
  const accepted = await call(`/orders/orders/${order.id}/accept`, { method: 'POST', token: pos })
  assert.equal(accepted.status, 'accepted')
  assert.ok(accepted.billId)
  order = accepted
})

await step('kitchen marks it ready and the guest page shows it', async () => {
  await call(`/orders/orders/${order.id}/status`, { token: pos, body: { status: 'ready' } })
  const g = await call(`/orders/public/orders/${tracking}`)
  assert.equal(g.status, 'ready')
})

await step('cashier takes cash; invoice total is taxed and rounded', async () => {
  const bill = await call(`/orders/bills/${order.billId}`, { token: pos })
  const inv = await call(`/orders/bills/${bill.id}/checkout`, { token: pos, body: { paymentMethod: 'cash', paid: 100, version: bill.version }, expect: 201 })
  assert.equal(inv.status, 'paid')
  assert.ok(Math.abs(inv.total * 20 - Math.round(inv.total * 20)) < 1e-9, 'cash total not rounded to 5 sen')
  assert.equal((await call(`/orders/public/orders/${tracking}`)).paid, true)
})

await step('takeaway quick sale by card', async () => {
  const r = await call('/orders/pos/sale', { token: pos, body: { type: 'takeaway', lines: [{ itemId: simple.id, qty: 1 }], paymentMethod: 'card' }, expect: 201 })
  assert.equal(r.invoice.paymentMethod, 'card')
})

await step('reports include today’s sales', async () => {
  const s = await call('/orders/reports/summary', { token: owner })
  assert.ok(s.totals.invoices >= 2)
})

await step('plan gating: a Lite restaurant cannot pair a kiosk', async () => {
  const lite = (await call('/identity/auth/login', { body: { email: 'owner@kopi.test', password: env.str('SEED_OWNER_PASSWORD', 'Owner@2026') } })).token
  const out = (await call('/identity/outlets', { token: lite }))[0].id
  const r = await call('/identity/pairing-codes', { token: lite, body: { type: 'KIOSK', name: 'x', outletId: out }, expect: 402 })
  assert.equal(r.code, 'plan_required')
})

console.log(failures ? `\n${failures} step(s) failed` : '\nAll end-to-end steps passed')
process.exit(failures ? 1 : 0)
