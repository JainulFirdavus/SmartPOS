/**
 * Real-time (socket.io) test against the running app.   npm run test:socket
 *
 * Opens the same kinds of sockets the screens open, through the API gateway:
 *   - owner (admin dashboard)   joins the restaurant room
 *   - POS device                joins the outlet room
 *   - guest phone               watches one order (track) and the menu (menu)
 *   - customer display          pairs with the POS for cart mirroring
 * then triggers real actions over HTTP and checks every socket gets the right event, exactly once.
 */
import assert from 'node:assert/strict'
import { io, type Socket } from 'socket.io-client'
import { env } from '@rp/common'

const BASE = `http://127.0.0.1:${env.port('gateway')}`
const G = `${BASE}/api`
let failures = 0

async function call<T = any>(p: string, opts: { method?: string; body?: unknown; token?: string } = {}): Promise<T> {
  const res = await fetch(`${G}${p}`, { method: opts.method ?? (opts.body === undefined ? 'GET' : 'POST'), headers: { ...(opts.body !== undefined && { 'content-type': 'application/json' }), ...(opts.token && { authorization: `Bearer ${opts.token}` }) }, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) })
  const data = (await res.json().catch(() => null)) as any
  if (!res.ok) throw new Error(`${p} → ${res.status} ${data?.error ?? ''}`)
  return data
}

type Got = { type: string; data: any }
function open(name: string, token?: string): Promise<Socket & { events: Got[] }> {
  return new Promise((resolve, reject) => {
    const s = io(BASE, { path: '/socket.io', transports: ['websocket'], auth: { token: token ?? '' }, reconnection: false, timeout: 5000 }) as Socket & { events: Got[] }
    s.events = []
    s.on('event', (e: Got) => s.events.push(e))
    s.once('connect', () => resolve(s))
    s.once('connect_error', (e) => reject(new Error(`${name} could not connect: ${e.message}`)))
  })
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
async function until(fn: () => boolean, ms = 4000) {
  const end = Date.now() + ms
  while (Date.now() < end) { if (fn()) return true; await wait(50) }
  return fn()
}
async function step(name: string, fn: () => Promise<void>) {
  try { await fn(); console.log(`  ✓ ${name}`) } catch (e) { failures++; console.log(`  ✗ ${name}\n      ${(e as Error).message}`) }
}

console.log(`Socket test against ${BASE}`)
const owner = (await call('/identity/auth/login', { body: { email: env.str('SEED_OWNER_EMAIL', 'owner@mamu.test'), password: env.str('SEED_OWNER_PASSWORD', 'Owner@2026') } })).token
const outletId = (await call('/identity/outlets', { token: owner }))[0].id
const code = (await call('/identity/pairing-codes', { token: owner, body: { type: 'POS', name: 'Socket test POS', outletId } })).code
const device = (await call('/identity/devices/pair', { body: { code } }))
const staff = (await call('/identity/auth/pin', { token: device.token, body: { pin: env.str('SEED_CASHIER_PIN', '1234') } })).token
const tables = await call<any[]>('/orders/tables', { token: owner })
const table = tables.find((t) => !t.billId) ?? tables[0]
const menu = await call('/catalog/public/menu/nasi-kandar-mamu-heritage')
const dish = menu.categories.flatMap((c: any) => c.items).find((i: any) => !i.modifierGroupIds.length && i.isAvailable)

const ownerSock = await open('owner', owner)
const posSock = await open('POS', staff)
const guestSock = await open('guest')
const displaySock = await open('customer display', device.token)
let tracking = ''
let orderId = ''

await step('all four sockets connect through the gateway', async () => {
  assert.ok(ownerSock.connected && posSock.connected && guestSock.connected && displaySock.connected)
})

await step('guest QR order reaches owner and POS once each (order.created)', async () => {
  ownerSock.events.length = 0
  posSock.events.length = 0
  const r = await call(`/orders/public/tables/${table.qrToken}/orders`, { body: { lines: [{ itemId: dish.id, qty: 1 }], customerName: 'Socket test' } })
  tracking = r.trackingToken
  guestSock.emit('watch', { track: tracking, menu: 'nasi-kandar-mamu-heritage' })
  assert.ok(await until(() => ownerSock.events.some((e) => e.type === 'order.created' && e.data.order.trackingToken === tracking)), 'owner did not get order.created')
  assert.ok(await until(() => posSock.events.some((e) => e.type === 'order.created' && e.data.order.trackingToken === tracking)), 'POS did not get order.created')
  await wait(300)
  const dupes = posSock.events.filter((e) => e.type === 'order.created' && e.data.order.trackingToken === tracking).length
  assert.equal(dupes, 1, `POS got order.created ${dupes} times`)
  orderId = ownerSock.events.find((e) => e.type === 'order.created')!.data.order.id
})

await step('accepting and bumping the order updates the guest phone (order.accepted → order.ready)', async () => {
  await wait(200)
  guestSock.events.length = 0
  await call(`/orders/orders/${orderId}/accept`, { method: 'POST', token: staff })
  assert.ok(await until(() => guestSock.events.some((e) => e.type === 'order.accepted')), 'guest did not get order.accepted')
  await call(`/orders/orders/${orderId}/status`, { token: staff, body: { status: 'ready' } })
  assert.ok(await until(() => guestSock.events.some((e) => e.type === 'order.ready')), 'guest did not get order.ready')
})

await step('bill changes reach the POS (bill.changed)', async () => {
  assert.ok(await until(() => posSock.events.some((e) => e.type === 'bill.changed')), 'no bill.changed')
})

await step('guest "call waiter" reaches the POS (table.call)', async () => {
  posSock.events.length = 0
  await call(`/orders/public/tables/${table.qrToken}/call`, { body: { reason: 'waiter' } })
  assert.ok(await until(() => posSock.events.some((e) => e.type === 'table.call' && e.data.tableName === table.name)), 'no table.call')
})

await step('menu edits reach the guest menu (menu.changed)', async () => {
  guestSock.events.length = 0
  await call(`/catalog/items/${dish.id}/availability`, { method: 'PATCH', token: staff, body: { isAvailable: false } })
  await call(`/catalog/items/${dish.id}/availability`, { method: 'PATCH', token: staff, body: { isAvailable: true } })
  assert.ok(await until(() => guestSock.events.some((e) => e.type === 'menu.changed')), 'guest menu did not get menu.changed')
})

await step('POS cart mirrors to the paired customer display (cart:update relay)', async () => {
  const pairCode = device.device.id.slice(0, 8)
  const got: any[] = []
  displaySock.on('cart:update', (c) => got.push(c))
  posSock.emit('display:join', { code: pairCode })
  displaySock.emit('display:join', { code: pairCode })
  await wait(300)
  posSock.emit('cart:update', { code: pairCode, payload: { items: [{ id: 'x', name: 'Roti Canai', qty: 2, price: 1.9 }], total: 3.8 } })
  assert.ok(await until(() => got.length > 0), 'display did not receive cart:update')
  assert.equal(got[0].total, 3.8)
})

await step('a guest socket without a token cannot join a restaurant room', async () => {
  guestSock.events.length = 0
  await call(`/orders/public/tables/${table.qrToken}/call`, { body: { reason: 'water' } })
  await wait(800)
  assert.ok(!guestSock.events.some((e) => e.type === 'table.call'), 'guest received staff-only table.call')
})

for (const s of [ownerSock, posSock, guestSock, displaySock]) s.disconnect()
// Tidy up: close the test bill and remove the test device.
try {
  const bill = (await call<any[]>('/orders/bills', { token: owner })).find((b) => b.orders.some((o: any) => o.trackingToken === tracking))
  if (bill) await call(`/orders/bills/${bill.id}/cancel`, { token: owner, body: { reason: 'socket test' } })
  await call(`/identity/devices/${device.device.id}`, { method: 'DELETE', token: owner })
} catch { /* best effort */ }

console.log(failures ? `\n${failures} socket check(s) failed` : '\nAll socket checks passed')
process.exit(failures ? 1 : 0)
