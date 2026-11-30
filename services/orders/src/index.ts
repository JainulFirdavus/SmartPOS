import type { FastifyInstance, FastifyRequest } from 'fastify'
import {
  ADMIN_ROLES, POS_ROLES, STAFF_ROLES,
  actorName, assertFeature, entitlementsFor, badRequest, callService, conflict, createService, env, forbidden, getEntitlements, hasFeature, merchantId, migrate,
  notFound, parse, publish, randomToken, requireInternal, requireMerchant, round2, rooms, rowsToCamel, toCamel, updateSet, z,
  type Channel, type OrderStatus,
} from '@rp/common'
import {
  MIGRATIONS, acceptOrder, billChanged, billDetail, checkoutBill, createOrder, db, getSettings, nextOrderNumber, openBillForTable, orderUpdated,
  orderWithItems, ordersWithItems, releaseStock, resolveLines, scope, setOrderStatus, type LineInput,
} from './core'
import { advanced, branches, exportReport, kitchenTimes, parseRange, summary } from './reports'

const pos = { preHandler: requireMerchant({ roles: POS_ROLES }) }
const cashierRoles = requireMerchant({ roles: ['owner', 'manager', 'cashier'] })
const admin = { preHandler: requireMerchant({ roles: ADMIN_ROLES }) }
const manager = requireMerchant({ roles: ['owner', 'manager'] })
const kitchen = { preHandler: requireMerchant({ roles: [...POS_ROLES, 'kitchen'], devices: ['KDS', 'ODS'] }) }
const anyScreen = { preHandler: requireMerchant({ roles: STAFF_ROLES, devices: [] }) }
const id = (req: FastifyRequest) => (req.params as { id: string }).id

const line = z.object({
  itemId: z.string().optional(),
  qty: z.number().int().min(1).max(999),
  modifierIds: z.array(z.string()).max(30).optional(),
  note: z.string().max(200).nullish(),
  custom: z.boolean().optional(),
  name: z.string().max(80).optional(),
  price: z.number().optional(),
})
const lines = z.array(line).min(1, 'Add at least one item').max(200)

/** The outlet a request acts on: the staff session's / device's outlet, else the restaurant's first outlet. */
async function outletOf(req: FastifyRequest) {
  const a = req.auth!
  const q = (req.query as { outletId?: string })?.outletId
  if (a.typ === 'device') return a.oid
  if (a.oid) return a.oid
  if (q) return q
  const row = await db.maybeOne<{ outlet_id: string }>('SELECT outlet_id FROM tables WHERE merchant_id = $1 LIMIT 1', [a.mid])
  if (row) return row.outlet_id
  const merchant = await callService<{ outlets: { id: string }[] }>('identity', `/internal/merchants/${a.mid}`)
  if (!merchant.outlets[0]) throw badRequest('Create an outlet first')
  return merchant.outlets[0].id
}

/**
 * Which branch an admin view shows. A session bound to an outlet (branch manager, staff on a device, the device itself)
 * always sees its own branch; anyone else may pick one with ?outletId= or get every branch (null).
 */
function branchOf(req: FastifyRequest): string | null {
  const a = req.auth!
  if (a.oid) return a.oid
  const q = (req.query as { outletId?: string })?.outletId
  if (!q) return null
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(q)) throw badRequest('Unknown outlet')
  return q
}

const channelOf = (req: FastifyRequest): Channel => {
  const a = req.auth!
  if (a.typ === 'device') return a.dtype === 'KIOSK' ? 'KIOSK' : a.dtype === 'MOBILE_POS' ? 'MOBILE' : 'POS'
  return (req.headers['x-device-type'] === 'MOBILE_POS' ? 'MOBILE' : 'POS')
}

const userRef = (req: FastifyRequest) => {
  const a = req.auth!
  return { id: a.typ === 'user' ? a.sub : null, name: actorName(req) }
}

function settingsOut(s: Record<string, any>) {
  const { merchant_id, updated_at, ...rest } = s
  return toCamel(rest)
}

/* ---------------- Settings ---------------- */

const appearanceSchema = z.object({
  style: z.enum(['aurora', 'classic']),
  mode: z.enum(['light', 'dark', 'system']),
  accent: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a hex colour like #f97316'),
})

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a hex colour like #f97316')
const viewSchema = z.object({ layout: z.enum(['grid', 'list']), grid: z.enum(['compact', 'standard', 'large']) })
const kdsSchema = z.object({
  colorBy: z.enum(['type', 'channel', 'station', 'off']),
  itemFlow: z.enum(['start_done', 'done_only']).default('start_done'),
  types: z.object({ dine_in: hex, takeaway: hex, delivery: hex }),
  channels: z.object({ POS: hex, QR: hex, KIOSK: hex, MOBILE: hex }),
  stations: z.array(z.object({
    key: z.string().regex(/^[a-z0-9][a-z0-9-]{0,29}$/, 'Station keys use lower-case letters, numbers and dashes'),
    name: z.string().trim().min(1, 'Give every station a name').max(30),
    color: hex,
  })).min(1, 'Keep at least one kitchen station').max(20)
    .refine((list) => new Set(list.map((x) => x.key)).size === list.length, 'Two stations have the same name'),
  showPayment: z.boolean().default(true),
  odsShowPayment: z.boolean().default(false),
  kdsView: viewSchema.default({ layout: 'grid', grid: 'standard' }),
  odsView: viewSchema.default({ layout: 'grid', grid: 'standard' }),
})

async function settingsRoutes(app: FastifyInstance) {
  app.get('/settings', anyScreen, async (req) => settingsOut(await getSettings(merchantId(req))))

  const body = z.object({
    storeName: z.string().trim().min(1).max(80), address: z.string().max(300), phone: z.string().max(30), currency: z.string().length(3).toUpperCase(), timezone: z.string().max(60),
    taxRate: z.number().min(0).max(100), taxLabel: z.string().trim().min(1).max(20), taxNumber: z.string().max(40), serviceChargeRate: z.number().min(0).max(100), cashRounding: z.boolean(),
    paymentMethods: z.object({ cash: z.boolean(), card: z.boolean(), qr: z.boolean(), online: z.boolean().optional() }).refine((m) => m.cash || m.card || m.qr, 'Turn on at least one payment method'),
    duitnowQrImage: z.string().max(1_500_000), receiptFooter: z.string().max(200), ticker: z.string().max(400), defaultOrderType: z.enum(['dine_in', 'takeaway']),
    qrAutoAccept: z.boolean(), qrRequireName: z.boolean(), qrAllowTakeaway: z.boolean(), kioskDineIn: z.boolean(), kioskAutoAccept: z.boolean(),
    kioskQuickNotes: z.array(z.string().trim().min(1).max(40)).max(16),
    kioskLayout: z.object({
      theme: z.object({ style: z.enum(['classic', 'aurora']), mode: z.enum(['light', 'dark']), accent: z.union([hex, z.literal('')]) }).partial(),
      font: z.enum(['brand', 'modern', 'rounded', 'elegant', 'bold']),
      autoFit: z.boolean(),
      scale: z.number().int().min(70).max(140),
      columns: z.enum(['auto', '2', '3', '4', '5', '6']),
      cardSize: z.enum(['sm', 'md', 'lg']),
      cardImage: z.enum(['wide', 'square', 'none']),
      cardDescription: z.boolean(),
      corners: z.enum(['sharp', 'soft', 'round']),
      categoryNav: z.enum(['side', 'top']),
      categoryImages: z.boolean(),
      popup: z.enum(['center', 'sheet', 'full']),
      popupImage: z.boolean(),
      attractOffers: z.boolean(),
      menuOffers: z.boolean(),
    }).partial(), // missing keys fall back to KIOSK_LAYOUT_DEFAULTS when read
    posTheme: z.enum(['service', 'midnight', 'forest', 'ember', 'pearl', 'sky', 'sunrise']),
    posLayout: z.object({ view: z.enum(['grid', 'list']), tileSize: z.enum(['sm', 'md', 'lg', 'xl']), showStock: z.boolean(), showImages: z.boolean(), menuPosition: z.enum(['left', 'top', 'bottom']).default('left'), menuSize: z.enum(['sm', 'md', 'lg']).default('md'), cartWidth: z.enum(['sm', 'md', 'lg']).default('md') }),
    appearance: z.object({ admin: appearanceSchema, pos: appearanceSchema }),
    kds: kdsSchema,
    printer: z.object({ mode: z.enum(['browser', 'network', 'bluetooth', 'usb']), width: z.union([z.literal(58), z.literal(80)]), autoPrint: z.boolean(), openDrawerOnCash: z.boolean(), drawerPin: z.union([z.literal(0), z.literal(1)]), host: z.string().max(255), port: z.number().int().min(1).max(65535), kitchenMode: z.enum(['none', 'network', 'browser']), kitchenHost: z.string().max(255), kitchenPort: z.number().int().min(1).max(65535) }),
    loyalty: z.object({ enabled: z.boolean(), pointsPerCurrency: z.number().min(0).max(100), redeemValue: z.number().min(0).max(100) }),
  }).partial()

  app.put('/settings', admin, async (req) => {
    const mid = merchantId(req)
    const data = parse(body, req.body)
    if (data.duitnowQrImage && !/^(data:image\/(png|jpeg|webp);base64,|https?:\/\/|\/api\/)/.test(data.duitnowQrImage)) throw badRequest('The DuitNow QR must be an image')
    // updateSet sends arrays as Postgres arrays; this one is a jsonb list, so send it as JSON.
    const values: Record<string, unknown> = { ...data, kioskQuickNotes: data.kioskQuickNotes && JSON.stringify(data.kioskQuickNotes) }
    const set = updateSet(values, 2)
    if (!set.count) throw badRequest('Nothing to update')
    const row = await db.one(`UPDATE settings SET ${set.sql}, updated_at = now() WHERE merchant_id = $1 RETURNING *`, [mid, ...set.values])
    await publish('settings.changed', { merchantId: mid, settings: settingsOut(row) }, [rooms.merchant(mid)])
    return settingsOut(row)
  })
}

/* ---------------- Tables & QR codes ---------------- */

async function tableRoutes(app: FastifyInstance) {
  app.get('/tables', anyScreen, async (req) => {
    const mid = merchantId(req)
    const a = req.auth!
    const outlet = a.typ === 'device' ? a.oid : a.oid ?? null
    const rows = await db.query(
      `SELECT t.*, b.id AS bill_id, b.guests, b.opened_at, b.version AS bill_version,
        (SELECT COALESCE(sum(oi.total),0) FROM orders o JOIN order_items oi ON oi.order_id = o.id WHERE o.bill_id = b.id AND o.status NOT IN ('pending','rejected','cancelled')) AS bill_total,
        (SELECT count(*)::int FROM orders o WHERE o.table_id = t.id AND o.status = 'pending') AS pending_orders,
        (SELECT count(*)::int FROM orders o WHERE o.bill_id = b.id AND o.status = 'ready') AS ready_orders
       FROM tables t LEFT JOIN bills b ON b.table_id = t.id AND b.status = 'open' AND NOT b.is_split
       WHERE t.merchant_id = $1 AND ($2::uuid IS NULL OR t.outlet_id = $2) ORDER BY t.area, t.sort_order, t.name`,
      [mid, outlet],
    )
    return rows.map((r) => ({ ...toCamel(r), billTotal: round2(r.bill_total), qrUrl: `${env.publicWebUrl}/table/${r.qr_token}` }))
  })

  const tableBody = z.object({ name: z.string().trim().min(1).max(30), area: z.string().trim().max(30).optional(), seats: z.number().int().min(1).max(50).optional(), outletId: z.string().uuid().optional(), rfidUid: z.string().max(64).nullish(), sortOrder: z.number().int().optional(), isActive: z.boolean().optional() })

  app.post('/tables', admin, async (req, reply) => {
    const mid = merchantId(req)
    const b = parse(tableBody, req.body)
    const oid = b.outletId ?? (await outletOf(req))
    const order = b.sortOrder ?? (await db.one<{ n: number }>('SELECT COALESCE(max(sort_order),0)+1 AS n FROM tables WHERE merchant_id = $1', [mid])).n
    const row = await db.one('INSERT INTO tables (merchant_id, outlet_id, name, area, seats, qr_token, rfid_uid, sort_order) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *', [mid, oid, b.name, b.area ?? 'Main', b.seats ?? 4, randomToken(9), b.rfidUid?.replace(/[^0-9A-Za-z]/g, '').toUpperCase() || null, order])
    await publish('tables.changed', { merchantId: mid }, [rooms.merchant(mid)])
    reply.code(201)
    return { ...toCamel(row), qrUrl: `${env.publicWebUrl}/table/${row.qr_token}` }
  })

  /** Bulk-create tables "T1".."Tn" (onboarding). */
  app.post('/tables/bulk', admin, async (req) => {
    const mid = merchantId(req)
    const b = parse(z.object({ prefix: z.string().trim().max(10).default('T'), from: z.number().int().min(1).max(999), to: z.number().int().min(1).max(999), area: z.string().max(30).default('Main'), seats: z.number().int().min(1).max(50).default(4) }), req.body)
    if (b.to < b.from || b.to - b.from > 100) throw badRequest('Create up to 100 tables at a time')
    const oid = await outletOf(req)
    for (let n = b.from; n <= b.to; n++) {
      await db.query('INSERT INTO tables (merchant_id, outlet_id, name, area, seats, qr_token, sort_order) VALUES ($1,$2,$3,$4,$5,$6,$7)', [mid, oid, `${b.prefix}${n}`, b.area, b.seats, randomToken(9), n])
    }
    await publish('tables.changed', { merchantId: mid }, [rooms.merchant(mid)])
    return { ok: true, created: b.to - b.from + 1 }
  })

  app.put('/tables/:id', admin, async (req) => {
    const mid = merchantId(req)
    const b = parse(tableBody.partial(), req.body)
    if (b.rfidUid !== undefined) b.rfidUid = b.rfidUid?.replace(/[^0-9A-Za-z]/g, '').toUpperCase() || null
    const set = updateSet(b, 3)
    if (!set.count) throw badRequest('Nothing to update')
    const row = await db.maybeOne(`UPDATE tables SET ${set.sql} WHERE id = $1 AND merchant_id = $2 RETURNING *`, [id(req), mid, ...set.values])
    if (!row) throw notFound('Table not found')
    await db.query("UPDATE bills SET label = $2 WHERE table_id = $1 AND status = 'open'", [row.id, row.name])
    await publish('tables.changed', { merchantId: mid }, [rooms.merchant(mid)])
    return toCamel(row)
  })

  app.post('/tables/:id/new-qr', admin, async (req) => {
    const mid = merchantId(req)
    const row = await db.maybeOne('UPDATE tables SET qr_token = $3 WHERE id = $1 AND merchant_id = $2 RETURNING *', [id(req), mid, randomToken(9)])
    if (!row) throw notFound('Table not found')
    return { ...toCamel(row), qrUrl: `${env.publicWebUrl}/table/${row.qr_token}` }
  })

  app.delete('/tables/:id', admin, async (req) => {
    const mid = merchantId(req)
    if (await db.maybeOne("SELECT 1 FROM bills WHERE table_id = $1 AND status = 'open'", [id(req)])) throw conflict('This table has an open bill. Close it first.')
    await db.query('DELETE FROM tables WHERE id = $1 AND merchant_id = $2', [id(req), mid])
    await publish('tables.changed', { merchantId: mid }, [rooms.merchant(mid)])
    return { ok: true }
  })

  /** RFID card tap on the POS: find the table/tab the card belongs to (POS RFID cards become table keys). */
  app.get('/tables/rfid/:uid', pos, async (req) => {
    const uid = (req.params as { uid: string }).uid.replace(/[^0-9A-Za-z]/g, '').toUpperCase()
    const row = await db.maybeOne('SELECT * FROM tables WHERE merchant_id = $1 AND rfid_uid = $2', [merchantId(req), uid])
    if (!row) throw notFound('This card is not linked to a table')
    return toCamel(row)
  })
}

/* ---------------- Guest QR ordering (public) ---------------- */

async function publicRoutes(app: FastifyInstance) {
  async function tableByToken(token: string) {
    const t = await db.maybeOne('SELECT t.*, s.store_name, s.qr_auto_accept, s.qr_require_name, s.qr_allow_takeaway, s.currency FROM tables t JOIN settings s ON s.merchant_id = t.merchant_id WHERE t.qr_token = $1 AND t.is_active', [token])
    if (!t) throw notFound('This QR code is no longer valid. Please ask our staff.')
    return t
  }

  app.get('/public/tables/:token', async (req) => {
    const t = await tableByToken((req.params as { token: string }).token)
    const [restaurant, ent] = await Promise.all([callService<{ slug: string; name: string }>('catalog', `/internal/restaurants/${t.merchant_id}`), getEntitlements(t.merchant_id).catch(() => null)])
    return {
      table: { id: t.id, name: t.name, area: t.area },
      restaurant: { slug: restaurant.slug, name: restaurant.name },
      ordering: { enabled: !!ent && hasFeature(ent, 'qr_ordering'), requireName: t.qr_require_name, allowTakeaway: t.qr_allow_takeaway, autoAccept: t.qr_auto_accept, crm: !!ent && hasFeature(ent, 'crm') },
    }
  })

  app.post('/public/tables/:token/orders', async (req, reply) => {
    const t = await tableByToken((req.params as { token: string }).token)
    await assertFeature(t.merchant_id, 'qr_ordering', 'Ordering from the table is not available. Please order with our staff.')
    const b = parse(z.object({ lines: z.array(line.omit({ custom: true, name: true, price: true })).min(1).max(60), customerName: z.string().trim().max(60).optional(), customerPhone: z.string().trim().max(20).optional(), note: z.string().trim().max(300).optional(), type: z.enum(['dine_in', 'takeaway']).default('dine_in') }), req.body)
    if (t.qr_require_name && !b.customerName) throw badRequest('Please enter your name')
    if (b.type === 'takeaway' && !t.qr_allow_takeaway) throw badRequest('Takeaway orders are not available from the table')
    const ent = await getEntitlements(t.merchant_id)
    const resolved = await resolveLines(t.merchant_id, 'QR', b.lines as LineInput[], false)
    const order = await createOrder({ mid: t.merchant_id, oid: t.outlet_id, channel: 'QR', type: b.type, tableId: t.id, lines: resolved, customerName: b.customerName, customerPhone: hasFeature(ent, 'crm') ? b.customerPhone : null, note: b.note, createdBy: b.customerName ? `Guest ${b.customerName}` : 'Guest', accept: t.qr_auto_accept })
    reply.code(201)
    return { number: order.number, trackingToken: order.trackingToken, status: order.status }
  })

  app.get('/public/orders/:token', async (req) => {
    const order = await db.maybeOne('SELECT * FROM orders WHERE tracking_token = $1', [(req.params as { token: string }).token])
    if (!order) throw notFound('Order not found')
    const full = await orderWithItems(order.id)
    const settings = await getSettings(order.merchant_id)
    const bill = order.bill_id ? await db.maybeOne('SELECT status, invoice_id FROM bills WHERE id = $1', [order.bill_id]) : null
    const table = order.table_id ? await db.maybeOne('SELECT qr_token FROM tables WHERE id = $1', [order.table_id]) : null
    const feedback = await db.maybeOne('SELECT rating FROM feedback WHERE order_id = $1', [order.id])
    const { merchantId: _m, deviceId: _d, customerPhone: _p, createdBy: _c, ...safe } = full
    return { ...safe, storeName: settings.store_name, currency: settings.currency, paid: bill?.status === 'closed', tableToken: table?.qr_token ?? null, feedbackGiven: !!feedback }
  })

  /** Guests at a table can call a waiter or ask for the bill; the POS shows a toast. */
  app.post('/public/tables/:token/call', async (req) => {
    const t = await tableByToken((req.params as { token: string }).token)
    const b = parse(z.object({ reason: z.enum(['waiter', 'bill', 'water']).default('waiter') }), req.body)
    await publish('table.call', { merchantId: t.merchant_id, tableId: t.id, tableName: t.name, reason: b.reason, at: new Date().toISOString() }, scope(t.merchant_id, t.outlet_id))
    return { ok: true }
  })

  app.post('/public/orders/:token/feedback', async (req, reply) => {
    const order = await db.maybeOne('SELECT * FROM orders WHERE tracking_token = $1', [(req.params as { token: string }).token])
    if (!order) throw notFound('Order not found')
    const b = parse(z.object({ rating: z.number().int().min(1).max(5), comment: z.string().trim().max(1000).optional() }), req.body)
    if (await db.maybeOne('SELECT 1 FROM feedback WHERE order_id = $1', [order.id])) throw conflict('Thanks, we already have your feedback')
    await db.query('INSERT INTO feedback (merchant_id, order_id, customer_name, rating, comment) VALUES ($1,$2,$3,$4,$5)', [order.merchant_id, order.id, order.customer_name, b.rating, b.comment ?? null])
    await publish('feedback.created', { merchantId: order.merchant_id, rating: b.rating }, [rooms.merchant(order.merchant_id)])
    reply.code(201)
    return { ok: true }
  })
}

/* ---------------- POS: orders & bills ---------------- */

async function posRoutes(app: FastifyInstance) {
  /** Everything a POS screen needs in one call. */
  app.get('/pos/bootstrap', anyScreen, async (req) => {
    const mid = merchantId(req)
    const oid = await outletOf(req)
    const [settings, openBills, pending, ent] = await Promise.all([
      getSettings(mid),
      db.query("SELECT id FROM bills WHERE merchant_id = $1 AND outlet_id = $2 AND status = 'open' ORDER BY opened_at", [mid, oid]),
      ordersWithItems("o.merchant_id = $1 AND o.outlet_id = $2 AND o.status = 'pending'", [mid, oid]),
      entitlementsFor(req),
    ])
    const bills = await Promise.all(openBills.map((b) => billDetail(b.id)))
    const shift = await db.maybeOne('SELECT * FROM shifts WHERE merchant_id = $1 AND outlet_id = $2 AND closed_at IS NULL ORDER BY opened_at DESC LIMIT 1', [mid, oid])
    return { outletId: oid, settings: settingsOut(settings), bills, pendingOrders: pending, entitlements: ent, shift: shift ? toCamel(shift) : null }
  })

  /** New order from the POS / mobile POS (accepted immediately → kitchen). */
  app.post('/orders', pos, async (req, reply) => {
    const mid = merchantId(req)
    const b = parse(z.object({ type: z.enum(['dine_in', 'takeaway', 'delivery']), tableId: z.string().uuid().nullish(), billId: z.string().uuid().nullish(), lines, note: z.string().max(300).nullish(), customerName: z.string().max(60).nullish(), customerPhone: z.string().max(20).nullish(), guests: z.number().int().min(1).max(99).optional() }), req.body)
    if (b.type === 'dine_in' && !b.tableId && !b.billId) throw badRequest('Choose a table for dine-in orders')
    const channel = channelOf(req)
    if (channel === 'MOBILE') await assertFeature(req, 'mobile_pos')
    const resolved = await resolveLines(mid, channel, b.lines as LineInput[], true)
    const order = await createOrder({ mid, oid: await outletOf(req), channel, type: b.type, tableId: b.tableId, billId: b.billId, lines: resolved, customerName: b.customerName, customerPhone: b.customerPhone, note: b.note, deviceId: req.auth?.typ === 'user' ? req.auth.did : null, createdBy: actorName(req), accept: true, guests: b.guests })
    reply.code(201)
    return { order, bill: order.billId ? await billDetail(order.billId) : null }
  })

  /** Order and pay in one step (counter takeaway). */
  app.post('/pos/sale', { preHandler: cashierRoles }, async (req, reply) => {
    const mid = merchantId(req)
    const b = parse(z.object({ type: z.enum(['dine_in', 'takeaway', 'delivery']).default('takeaway'), tableId: z.string().uuid().nullish(), lines, note: z.string().max(300).nullish(), customerName: z.string().max(60).nullish(), customerPhone: z.string().max(20).nullish(), discount: z.number().min(0).optional(), paymentMethod: z.enum(['cash', 'card', 'qr', 'online']), paid: z.number().min(0).optional(), redeemPoints: z.number().int().min(0).optional() }), req.body)
    const channel = channelOf(req)
    const resolved = await resolveLines(mid, channel, b.lines as LineInput[], true)
    const order = await createOrder({ mid, oid: await outletOf(req), channel, type: b.type, tableId: b.type === 'dine_in' ? b.tableId : null, lines: resolved, customerName: b.customerName, note: b.note, deviceId: req.auth?.typ === 'user' ? req.auth.did : null, createdBy: actorName(req), accept: true })
    const ent = await entitlementsFor(req)
    try {
      const invoice = await checkoutBill(mid, order.billId!, { discount: b.discount, paymentMethod: b.paymentMethod, paid: b.paid, customerPhone: b.customerPhone, customerName: b.customerName, redeemPoints: b.redeemPoints }, userRef(req), hasFeature(ent, 'crm'))
      reply.code(201)
      return { order: await orderWithItems(order.id), invoice }
    } catch (err) {
      // Payment failed validation: undo the order so the cashier can fix the payment and try again.
      await setOrderStatus(mid, order.id, 'cancelled', actorName(req), 'Payment not completed').catch(() => {})
      await db.query("UPDATE bills SET status = 'cancelled', closed_at = now() WHERE id = $1 AND status = 'open'", [order.billId])
      throw err
    }
  })

  app.get('/orders', anyScreen, async (req) => {
    const mid = merchantId(req)
    const q = req.query as { status?: string; scope?: string; limit?: string; channel?: string }
    const outlet = branchOf(req)
    if (q.scope === 'today' || !q.status) {
      return ordersWithItems(`o.merchant_id = $1 AND ($2::uuid IS NULL OR o.outlet_id = $2) AND o.created_at > now() - interval '24 hours' AND ($3::text IS NULL OR o.channel = $3)`, [mid, outlet, q.channel || null], 'o.created_at DESC')
    }
    const statuses = q.status.split(',').filter(Boolean)
    return ordersWithItems(`o.merchant_id = $1 AND ($2::uuid IS NULL OR o.outlet_id = $2) AND o.status = ANY($3::text[])`, [mid, outlet, statuses], 'o.created_at')
  })

  app.get('/orders/history', admin, async (req) => {
    const q = req.query as { from?: string; to?: string; channel?: string; status?: string; limit?: string }
    const s = await getSettings(merchantId(req))
    const r = parseRange(q, s.timezone)
    return ordersWithItems('o.merchant_id = $1 AND o.created_at BETWEEN $2 AND $3 AND ($4::text IS NULL OR o.channel = $4) AND ($5::text IS NULL OR o.status = $5) AND ($6::uuid IS NULL OR o.outlet_id = $6)', [merchantId(req), r.from, r.to, q.channel || null, q.status || null, branchOf(req)], 'o.created_at DESC LIMIT 500')
  })

  app.get('/orders/:id', anyScreen, async (req) => {
    const o = await orderWithItems(id(req))
    if (o.merchantId !== merchantId(req)) throw notFound('Order not found')
    return o
  })

  app.post('/orders/:id/accept', pos, async (req) => acceptOrder(merchantId(req), id(req), actorName(req)))
  app.post('/orders/:id/reject', pos, async (req) => {
    const b = parse(z.object({ reason: z.string().trim().max(200).optional() }), req.body)
    return setOrderStatus(merchantId(req), id(req), 'rejected', actorName(req), b.reason || 'Rejected by staff')
  })
  app.post('/orders/:id/status', kitchen, async (req) => {
    const b = parse(z.object({ status: z.enum(['preparing', 'ready', 'served', 'completed', 'cancelled']), reason: z.string().max(200).optional() }), req.body)
    if (b.status === 'cancelled') {
      const a = req.auth!
      if (a.typ !== 'user' || !['owner', 'manager', 'super_admin', 'cashier'].includes(a.role)) throw forbidden('Ask a cashier or manager to cancel orders')
    }
    return setOrderStatus(merchantId(req), id(req), b.status as OrderStatus, actorName(req), b.reason)
  })

  /** Change the quantity of a line (0 = void). Stock is given back. */
  app.patch('/order-items/:id', pos, async (req) => {
    const mid = merchantId(req)
    const b = parse(z.object({ qty: z.number().int().min(0).max(999), reason: z.string().max(200).optional() }), req.body)
    const item = await db.maybeOne('SELECT oi.*, o.status AS order_status, o.bill_id, o.outlet_id, o.stock_reserved FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE oi.id = $1 AND oi.merchant_id = $2', [id(req), mid])
    if (!item) throw notFound('Item not found')
    if (item.bill_id) {
      const bill = await db.one('SELECT status FROM bills WHERE id = $1', [item.bill_id])
      if (bill.status !== 'open') throw conflict('This bill is already closed')
    }
    const delta = b.qty - item.qty
    if (delta === 0) return orderWithItems(item.order_id)
    const a = req.auth!
    if (delta < 0 && a.typ === 'user' && a.role === 'waiter') throw forbidden('Ask a cashier or manager to remove items')
    if (delta > 0 && item.stock_reserved && item.track_stock && item.item_id) await callService('catalog', '/internal/stock/reserve', { body: { merchantId: mid, lines: [{ itemId: item.item_id, qty: delta }] } })
    await db.query('UPDATE order_items SET qty = $2, total = round(unit_price * $2, 2), voided_qty = voided_qty + GREATEST(0, $3) WHERE id = $1', [item.id, b.qty, -delta])
    await db.query('UPDATE orders SET subtotal = (SELECT COALESCE(sum(total),0) FROM order_items WHERE order_id = $1), updated_at = now() WHERE id = $1', [item.order_id])
    if (item.bill_id) await db.query('UPDATE bills SET version = version + 1 WHERE id = $1', [item.bill_id])
    if (delta < 0 && item.stock_reserved) await releaseStock(mid, [{ itemId: item.item_id, qty: -delta, trackStock: item.track_stock }])
    if (delta < 0) await callService('identity', '/internal/audit', { body: { merchantId: mid, actorName: actorName(req), action: 'order.item_voided', target: `${-delta} × ${item.name}`, meta: { reason: b.reason } } }).catch(() => {})
    return orderUpdated(mid, item.order_id)
  })

  /* Bills */
  app.get('/bills', anyScreen, async (req) => {
    const mid = merchantId(req)
    const oid = await outletOf(req)
    const q = req.query as { status?: string }
    if (q.status === 'closed') {
      return rowsToCamel(await db.query("SELECT * FROM bills WHERE merchant_id = $1 AND status <> 'open' ORDER BY closed_at DESC NULLS LAST LIMIT 100", [mid]))
    }
    const open = await db.query("SELECT id FROM bills WHERE merchant_id = $1 AND outlet_id = $2 AND status = 'open' ORDER BY opened_at", [mid, oid])
    return Promise.all(open.map((b) => billDetail(b.id)))
  })

  app.get('/bills/:id', anyScreen, async (req) => {
    const bill = await billDetail(id(req))
    if (bill.merchantId !== merchantId(req)) throw notFound('Bill not found')
    return bill
  })

  /** Seat guests at a table before ordering. */
  app.post('/bills', pos, async (req, reply) => {
    const mid = merchantId(req)
    const b = parse(z.object({ tableId: z.string().uuid(), guests: z.number().int().min(1).max(99).default(1), note: z.string().max(160).optional() }), req.body)
    const oid = await outletOf(req)
    const bill = await db.tx((t) => openBillForTable(t, mid, oid, b.tableId, actorName(req), b.guests))
    if (b.note) await db.query('UPDATE bills SET note = $2 WHERE id = $1', [bill.id, b.note])
    await billChanged(mid, bill.outlet_id, bill.id)
    reply.code(201)
    return billDetail(bill.id)
  })

  app.patch('/bills/:id', pos, async (req) => {
    const mid = merchantId(req)
    const b = parse(z.object({ guests: z.number().int().min(1).max(99).optional(), note: z.string().max(160).nullish(), tableId: z.string().uuid().optional(), customerPhone: z.string().max(20).optional(), customerName: z.string().max(60).optional() }), req.body)
    const bill = await db.maybeOne("SELECT * FROM bills WHERE id = $1 AND merchant_id = $2 AND status = 'open'", [id(req), mid])
    if (!bill) throw notFound('Open bill not found')
    await db.tx(async (t) => {
      if (b.tableId && b.tableId !== bill.table_id) {
        // Move the whole bill to another (free) table.
        const target = await t.maybeOne('SELECT * FROM tables WHERE id = $1 AND merchant_id = $2', [b.tableId, mid])
        if (!target) throw notFound('Table not found')
        if (await t.maybeOne("SELECT 1 FROM bills WHERE table_id = $1 AND status = 'open' AND NOT is_split", [b.tableId])) throw conflict(`${target.name} already has a bill. Use "Merge" instead.`)
        await t.query("UPDATE bills SET table_id = $2, label = $3, type = 'dine_in' WHERE id = $1", [bill.id, target.id, target.name])
        await t.query('UPDATE orders SET table_id = $2, table_name = $3 WHERE bill_id = $1', [bill.id, target.id, target.name])
      }
      if (b.guests !== undefined) await t.query('UPDATE bills SET guests = $2 WHERE id = $1', [bill.id, b.guests])
      if (b.note !== undefined) await t.query('UPDATE bills SET note = $2 WHERE id = $1', [bill.id, b.note])
      if (b.customerPhone) {
        const ent = await entitlementsFor(req)
        if (hasFeature(ent, 'crm')) {
          const { upsertCustomer } = await import('./core')
          const cid = await upsertCustomer(t, mid, b.customerName ?? '', b.customerPhone)
          await t.query('UPDATE bills SET customer_id = $2 WHERE id = $1', [bill.id, cid])
        }
      }
      await t.query('UPDATE bills SET version = version + 1 WHERE id = $1', [bill.id])
    })
    await billChanged(mid, bill.outlet_id, bill.id)
    return billDetail(bill.id)
  })

  /** Add a round to an existing bill. */
  app.post('/bills/:id/orders', pos, async (req, reply) => {
    const mid = merchantId(req)
    const b = parse(z.object({ lines, note: z.string().max(300).nullish() }), req.body)
    const bill = await db.maybeOne("SELECT * FROM bills WHERE id = $1 AND merchant_id = $2 AND status = 'open'", [id(req), mid])
    if (!bill) throw conflict('This bill is closed')
    const channel = channelOf(req)
    const resolved = await resolveLines(mid, channel, b.lines as LineInput[], true)
    const order = await createOrder({ mid, oid: bill.outlet_id, channel, type: bill.type, tableId: bill.table_id, billId: bill.id, lines: resolved, note: b.note, deviceId: req.auth?.typ === 'user' ? req.auth.did : null, createdBy: actorName(req), accept: true })
    reply.code(201)
    return { order, bill: await billDetail(bill.id) }
  })

  app.post('/bills/:id/checkout', { preHandler: cashierRoles }, async (req, reply) => {
    const mid = merchantId(req)
    const b = parse(z.object({ discount: z.number().min(0).optional(), paymentMethod: z.enum(['cash', 'card', 'qr', 'online']), paid: z.number().min(0).optional(), version: z.number().int().optional(), customerPhone: z.string().max(20).nullish(), customerName: z.string().max(60).nullish(), redeemPoints: z.number().int().min(0).optional() }), req.body)
    const ent = await entitlementsFor(req)
    const invoice = await checkoutBill(mid, id(req), b, userRef(req), hasFeature(ent, 'crm'))
    reply.code(201)
    return invoice
  })

  /** Join two tables: every order on the other bill moves here. */
  app.post('/bills/:id/merge', pos, async (req) => {
    const mid = merchantId(req)
    const { fromBillId } = parse(z.object({ fromBillId: z.string().uuid() }), req.body)
    if (fromBillId === id(req)) throw badRequest('Choose a different bill to merge')
    const target = await db.tx(async (t) => {
      const target = await t.maybeOne("SELECT * FROM bills WHERE id = $1 AND merchant_id = $2 AND status = 'open' FOR UPDATE", [id(req), mid])
      const source = await t.maybeOne("SELECT * FROM bills WHERE id = $1 AND merchant_id = $2 AND status = 'open' FOR UPDATE", [fromBillId, mid])
      if (!target || !source) throw conflict('One of the bills was closed meanwhile')
      await t.query('UPDATE orders SET bill_id = $2, table_id = COALESCE($3, table_id), table_name = COALESCE($4, table_name) WHERE bill_id = $1', [source.id, target.id, target.table_id, target.table_id ? target.label : null])
      await t.query("UPDATE bills SET status = 'merged', merged_into = $2, closed_at = now(), closed_by = $3 WHERE id = $1", [source.id, target.id, actorName(req)])
      await t.query('UPDATE bills SET guests = LEAST(99, guests + $2), version = version + 1 WHERE id = $1', [target.id, source.guests])
      return { target, source }
    })
    await billChanged(mid, target.source.outlet_id, target.source.id)
    await billChanged(mid, target.target.outlet_id, target.target.id)
    return billDetail(target.target.id)
  })

  /** Split: move chosen quantities to a new bill on the same table (each part is paid separately). */
  app.post('/bills/:id/split', pos, async (req) => {
    const mid = merchantId(req)
    const b = parse(z.object({ items: z.array(z.object({ orderItemId: z.string().uuid(), qty: z.number().int().min(1) })).min(1).max(200) }), req.body)
    const result = await db.tx(async (t) => {
      const source = await t.maybeOne("SELECT * FROM bills WHERE id = $1 AND merchant_id = $2 AND status = 'open' FOR UPDATE", [id(req), mid])
      if (!source) throw conflict('This bill is closed')
      const settings = await t.one('SELECT timezone FROM settings WHERE merchant_id = $1', [mid])
      const splits = (await t.one<{ n: number }>("SELECT count(*)::int AS n FROM bills WHERE table_id IS NOT DISTINCT FROM $1 AND is_split AND opened_at > now() - interval '1 day'", [source.table_id])).n
      const target = await t.one('INSERT INTO bills (merchant_id, outlet_id, table_id, label, type, guests, is_split, opened_by, customer_id) VALUES ($1,$2,$3,$4,$5,1,true,$6,$7) RETURNING *', [mid, source.outlet_id, source.table_id, `${source.label} · split ${splits + 2}`, source.type, actorName(req), source.customer_id])
      const number = await nextOrderNumber(t, mid, 'POS', settings.timezone)
      const splitOrder = await t.one(
        "INSERT INTO orders (merchant_id, outlet_id, bill_id, number, channel, type, table_id, table_name, status, subtotal, tracking_token, created_by, stock_reserved, accepted_at, note) VALUES ($1,$2,$3,$4,'POS',$5,$6,$7,'served',0,$8,$9,true, now(), 'Split from bill') RETURNING *",
        [mid, source.outlet_id, target.id, number, source.type, source.table_id, source.table_id ? source.label : null, randomToken(12), actorName(req)],
      )
      for (const m of b.items) {
        const it = await t.maybeOne('SELECT oi.* FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE oi.id = $1 AND o.bill_id = $2 FOR UPDATE', [m.orderItemId, source.id])
        if (!it || m.qty > it.qty) throw badRequest('Some items to split are no longer on this bill')
        if (m.qty === it.qty) {
          await t.query('UPDATE order_items SET order_id = $2 WHERE id = $1', [it.id, splitOrder.id])
        } else {
          await t.query('UPDATE order_items SET qty = qty - $2, total = round(unit_price * (qty - $2), 2) WHERE id = $1', [it.id, m.qty])
          await t.query('INSERT INTO order_items (order_id, merchant_id, item_id, name, category_id, qty, base_price, unit_price, modifiers, total, cost, station, note, track_stock, custom, kds_done) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,round($8 * $6, 2),$10,$11,$12,$13,$14,true)', [splitOrder.id, mid, it.item_id, it.name, it.category_id, m.qty, it.base_price, it.unit_price, JSON.stringify(it.modifiers), it.cost, it.station, it.note, it.track_stock, it.custom])
        }
      }
      await t.query('UPDATE orders o SET subtotal = (SELECT COALESCE(sum(total),0) FROM order_items WHERE order_id = o.id) WHERE bill_id = ANY($1::uuid[])', [[source.id, target.id]])
      await t.query('UPDATE bills SET version = version + 1 WHERE id = ANY($1::uuid[])', [[source.id, target.id]])
      return { source, target }
    })
    await billChanged(mid, result.source.outlet_id, result.source.id)
    await billChanged(mid, result.target.outlet_id, result.target.id)
    return { source: await billDetail(result.source.id), target: await billDetail(result.target.id) }
  })

  /** Move one order to another table's bill. */
  app.post('/orders/:id/move', pos, async (req) => {
    const mid = merchantId(req)
    const { tableId } = parse(z.object({ tableId: z.string().uuid() }), req.body)
    const order = await db.maybeOne('SELECT * FROM orders WHERE id = $1 AND merchant_id = $2', [id(req), mid])
    if (!order) throw notFound('Order not found')
    const res = await db.tx(async (t) => {
      const target = await openBillForTable(t, mid, order.outlet_id, tableId, actorName(req))
      if (target.id === order.bill_id) throw badRequest('The order is already on that table')
      await t.query('UPDATE orders SET bill_id = $2, table_id = $3, table_name = $4, updated_at = now() WHERE id = $1', [order.id, target.id, tableId, target.label])
      await t.query('UPDATE bills SET version = version + 1 WHERE id = ANY($1::uuid[])', [[target.id, order.bill_id].filter(Boolean)])
      if (order.bill_id) {
        const left = await t.one<{ n: number }>("SELECT count(*)::int AS n FROM orders WHERE bill_id = $1 AND status NOT IN ('rejected','cancelled')", [order.bill_id])
        if (!left.n) await t.query("UPDATE bills SET status = 'cancelled', closed_at = now(), closed_by = $2 WHERE id = $1 AND status = 'open'", [order.bill_id, actorName(req)])
      }
      return target
    })
    if (order.bill_id) await billChanged(mid, order.outlet_id, order.bill_id)
    return orderUpdated(mid, order.id).then(async () => billDetail(res.id))
  })

  /** Cancel a bill. Cashiers may only cancel empty bills; managers may cancel bills with orders (stock is returned). */
  app.post('/bills/:id/cancel', pos, async (req) => {
    const mid = merchantId(req)
    const b = parse(z.object({ reason: z.string().max(200).optional() }), req.body)
    const detail = await billDetail(id(req))
    if (detail.merchantId !== mid) throw notFound('Bill not found')
    if (detail.status !== 'open') throw conflict('This bill is already closed')
    const a = req.auth!
    const live = detail.orders.filter((o: any) => !['rejected', 'cancelled'].includes(o.status))
    if (live.length && a.typ === 'user' && !['owner', 'manager', 'super_admin'].includes(a.role)) throw forbidden('Only a manager can cancel a bill that has orders')
    await db.query("UPDATE bills SET status = 'cancelled', closed_at = now(), closed_by = $2, note = COALESCE($3, note) WHERE id = $1 AND status = 'open'", [detail.id, actorName(req), b.reason ?? null])
    for (const o of live) await setOrderStatus(mid, o.id, 'cancelled', actorName(req), b.reason ?? 'Bill cancelled').catch(() => {})
    if (live.length) await callService('identity', '/internal/audit', { body: { merchantId: mid, actorName: actorName(req), action: 'bill.cancelled', target: detail.label, meta: { reason: b.reason, orders: live.map((o: any) => o.number) } } }).catch(() => {})
    await billChanged(mid, detail.outletId, detail.id)
    return { ok: true }
  })
}

/* ---------------- Kiosk ---------------- */

async function kioskRoutes(app: FastifyInstance) {
  const kiosk = { preHandler: requireMerchant({ roles: POS_ROLES, devices: ['KIOSK'] }) }
  app.post('/kiosk/orders', kiosk, async (req, reply) => {
    const mid = merchantId(req)
    await assertFeature(req, 'kiosk')
    const b = parse(z.object({ type: z.enum(['dine_in', 'takeaway']), lines: z.array(line.omit({ custom: true, name: true, price: true })).min(1).max(60), customerName: z.string().trim().max(40).optional(), note: z.string().trim().max(300).optional(), tableId: z.string().uuid().nullish() }), req.body)
    const settings = await getSettings(mid)
    if (b.type === 'dine_in' && !settings.kiosk_dine_in) throw badRequest('Dine-in is not available on the kiosk')
    const resolved = await resolveLines(mid, 'KIOSK', b.lines as LineInput[], false)
    const a = req.auth!
    const order = await createOrder({ mid, oid: await outletOf(req), channel: 'KIOSK', type: b.type, tableId: b.tableId, lines: resolved, customerName: b.customerName, note: b.note || null, createdBy: a.typ === 'device' ? a.name : actorName(req), deviceId: a.typ === 'device' ? a.sub : null, accept: settings.kiosk_auto_accept })
    reply.code(201)
    return { number: order.number, trackingToken: order.trackingToken, total: order.subtotal, status: order.status }
  })
}

/* ---------------- KDS / ODS ---------------- */

/** Bills among `ids` that are paid (closed by a checkout). */
async function paidBills(ids: (string | null | undefined)[]) {
  const list = [...new Set(ids.filter(Boolean))] as string[]
  if (!list.length) return new Set<string>()
  const rows = await db.query<{ id: string }>("SELECT id FROM bills WHERE id = ANY($1::uuid[]) AND status = 'closed'", [list])
  return new Set(rows.map((r) => r.id))
}

async function kitchenRoutes(app: FastifyInstance) {
  app.get('/kds', kitchen, async (req) => {
    const mid = merchantId(req)
    const a = req.auth!
    const outlet = a.typ === 'device' ? a.oid : a.oid ?? null
    const station = (req.query as { station?: string }).station
    const list = await ordersWithItems("o.merchant_id = $1 AND ($2::uuid IS NULL OR o.outlet_id = $2) AND (o.status IN ('accepted','preparing') OR (o.status = 'ready' AND o.ready_at > now() - interval '20 minutes'))", [mid, outlet])
    const paid = await paidBills(list.map((o) => o.billId))
    return list
      .map((o) => ({ ...o, paid: !!o.billId && paid.has(o.billId), items: o.items.filter((i: any) => i.qty > 0 && (!station || station === 'all' || i.station === station)) }))
      .filter((o) => o.items.length)
  })

  /**
   * Kitchen item actions, each timed and signed: start (cooking), done, or reset (back to waiting).
   * The first started/finished item moves the order to "preparing"; the last finished one makes it ready.
   */
  async function kitchenItem(req: FastifyRequest, itemId: string, action: 'start' | 'done' | 'reset') {
    const mid = merchantId(req)
    const by = actorName(req)
    const sql = {
      start: 'UPDATE order_items SET kds_started_at = COALESCE(kds_started_at, now()), kds_started_by = COALESCE(kds_started_by, $3), kds_done = false, kds_done_at = NULL, kds_done_by = NULL WHERE id = $1 AND merchant_id = $2 RETURNING order_id',
      done: 'UPDATE order_items SET kds_done = true, kds_done_at = now(), kds_done_by = $3 WHERE id = $1 AND merchant_id = $2 RETURNING order_id',
      reset: 'UPDATE order_items SET kds_done = false, kds_done_at = NULL, kds_done_by = NULL, kds_started_at = NULL, kds_started_by = NULL WHERE id = $1 AND merchant_id = $2 RETURNING order_id',
    }[action]
    const item = await db.maybeOne(sql, action === 'reset' ? [itemId, mid] : [itemId, mid, by])
    if (!item) throw notFound('Item not found')
    const order = await db.one('SELECT status FROM orders WHERE id = $1', [item.order_id])
    if (action !== 'reset' && order.status === 'accepted') await db.query("UPDATE orders SET status = 'preparing', kitchen_started_at = COALESCE(kitchen_started_at, now()), updated_at = now() WHERE id = $1", [item.order_id])
    if (action === 'done') {
      const left = await db.one<{ n: number }>('SELECT count(*)::int AS n FROM order_items WHERE order_id = $1 AND NOT kds_done AND qty > 0', [item.order_id])
      if (!left.n && ['accepted', 'preparing'].includes(order.status)) return setOrderStatus(mid, item.order_id, 'ready', by)
    }
    return orderUpdated(mid, item.order_id)
  }

  app.post('/order-items/:id/kds', kitchen, async (req) => kitchenItem(req, id(req), parse(z.object({ action: z.enum(['start', 'done', 'reset']) }), req.body).action))

  /**
   * Batch cooking from the KDS "All day" panel: start or finish the same dish across several tickets at once.
   * Each ticket item is still timed and signed on its own; items whose order already left the kitchen are skipped.
   */
  app.post('/order-items/kds-batch', kitchen, async (req) => {
    const mid = merchantId(req)
    const b = parse(z.object({ ids: z.array(z.string().uuid()).min(1).max(200), action: z.enum(['start', 'done']) }), req.body)
    const rows = await db.query<{ id: string }>(
      `SELECT i.id FROM order_items i JOIN orders o ON o.id = i.order_id
       WHERE i.id = ANY($1::uuid[]) AND i.merchant_id = $2 AND i.qty > 0 AND NOT i.kds_done AND o.status IN ('accepted','preparing')
         AND ($3::text = 'done' OR i.kds_started_at IS NULL)
       ORDER BY o.created_at, i.created_at`,
      [b.ids, mid, b.action],
    )
    for (const r of rows) await kitchenItem(req, r.id, b.action)
    return { ok: true, count: rows.length, skipped: b.ids.length - rows.length }
  })

  /** Older screens: { done: true | false }. */
  app.post('/order-items/:id/done', kitchen, async (req) => kitchenItem(req, id(req), parse(z.object({ done: z.boolean() }), req.body).done ? 'done' : 'reset'))

  /** "Start all": starts every waiting item of the order (optionally only one station's). */
  app.post('/orders/:id/kds-start', kitchen, async (req) => {
    const mid = merchantId(req)
    const station = parse(z.object({ station: z.string().max(30).optional() }), req.body ?? {}).station
    const order = await db.maybeOne('SELECT id, status FROM orders WHERE id = $1 AND merchant_id = $2', [id(req), mid])
    if (!order) throw notFound('Order not found')
    if (!['accepted', 'preparing'].includes(order.status)) throw conflict('This order is not in the kitchen')
    await db.query("UPDATE order_items SET kds_started_at = now(), kds_started_by = $3 WHERE order_id = $1 AND qty > 0 AND kds_started_at IS NULL AND NOT kds_done AND ($2::text IS NULL OR $2 = 'all' OR station = $2)", [order.id, station ?? null, actorName(req)])
    await db.query("UPDATE orders SET status = 'preparing', kitchen_started_at = COALESCE(kitchen_started_at, now()), updated_at = now() WHERE id = $1", [order.id])
    return orderUpdated(mid, order.id)
  })

  app.get('/ods', kitchen, async (req) => {
    const mid = merchantId(req)
    const a = req.auth!
    const outlet = a.typ === 'device' ? a.oid : a.oid ?? null
    const rows = await db.query("SELECT o.id, o.number, o.status, o.type, o.channel, o.customer_name, o.table_name, o.ready_at, o.created_at, (b.status = 'closed') AS paid FROM orders o LEFT JOIN bills b ON b.id = o.bill_id WHERE o.merchant_id = $1 AND ($2::uuid IS NULL OR o.outlet_id = $2) AND ((o.status IN ('accepted','preparing') AND o.created_at > now() - interval '6 hours') OR (o.status = 'ready' AND o.ready_at > now() - interval '30 minutes')) ORDER BY o.created_at", [mid, outlet])
    const settings = await getSettings(mid)
    return { storeName: settings.store_name, preparing: rowsToCamel(rows.filter((r) => r.status !== 'ready')), ready: rowsToCamel(rows.filter((r) => r.status === 'ready')) }
  })
}

/* ---------------- Invoices, drawer, shifts ---------------- */

async function invoiceRoutes(app: FastifyInstance) {
  app.get('/invoices', anyScreen, async (req) => {
    const mid = merchantId(req)
    const q = req.query as { from?: string; to?: string; q?: string; status?: string; limit?: string }
    const s = await getSettings(mid)
    const r = parseRange(q, s.timezone)
    const a = req.auth!
    const recentOnly = a.typ === 'device' || (a.typ === 'user' && !['owner', 'manager', 'super_admin'].includes(a.role))
    return rowsToCamel(await db.query(
      `SELECT * FROM invoices WHERE merchant_id = $1 AND created_at BETWEEN $2 AND $3 AND ($4::text IS NULL OR number ILIKE '%' || $4 || '%' OR table_name ILIKE '%' || $4 || '%') AND ($5::text IS NULL OR status = $5) AND ($7::uuid IS NULL OR outlet_id = $7) ORDER BY created_at DESC LIMIT $6`,
      [mid, recentOnly ? new Date(Date.now() - 864e5) : r.from, r.to, q.q?.trim() || null, q.status || null, Math.min(Number(q.limit) || 200, 1000), branchOf(req)],
    ))
  })

  app.get('/invoices/:id', anyScreen, async (req) => {
    const mid = merchantId(req)
    const inv = await db.maybeOne('SELECT * FROM invoices WHERE id = $1 AND merchant_id = $2', [id(req), mid])
    if (!inv) throw notFound('Invoice not found')
    const s = await getSettings(mid)
    return { invoice: toCamel(inv), store: { storeName: s.store_name, address: s.address, phone: s.phone, taxLabel: s.tax_label, taxNumber: s.tax_number, receiptFooter: s.receipt_footer, currency: s.currency, paperWidth: s.printer.width } }
  })

  app.post('/invoices/:id/void', { preHandler: manager }, async (req) => {
    const mid = merchantId(req)
    const b = parse(z.object({ reason: z.string().trim().min(3, 'Give a reason').max(200) }), req.body)
    const inv = await db.maybeOne("UPDATE invoices SET status = 'void', void_reason = $3, voided_at = now(), voided_by = $4 WHERE id = $1 AND merchant_id = $2 AND status = 'paid' RETURNING *", [id(req), mid, b.reason, actorName(req)])
    if (!inv) throw conflict('Invoice not found or already void')
    if (inv.customer_id) await db.query('UPDATE customers SET points = GREATEST(0, points - $2), total_spent = GREATEST(0, total_spent - $3) WHERE id = $1', [inv.customer_id, inv.points_earned, inv.total])
    await callService('identity', '/internal/audit', { body: { merchantId: mid, actorName: actorName(req), action: 'invoice.voided', target: inv.number, meta: { reason: b.reason, total: inv.total } } }).catch(() => {})
    await publish('invoice.voided', { merchantId: mid, invoiceId: inv.id }, scope(mid, inv.outlet_id))
    return toCamel(inv)
  })

  app.post('/drawer/open', { preHandler: cashierRoles }, async (req) => {
    const mid = merchantId(req)
    const b = parse(z.object({ reason: z.enum(['sale', 'no_sale', 'test']), note: z.string().max(160).optional(), invoiceNumber: z.string().max(40).optional(), amount: z.number().optional() }), req.body)
    if (b.reason === 'no_sale' && !b.note) throw badRequest('Say why you are opening the drawer')
    await db.query('INSERT INTO drawer_events (merchant_id, outlet_id, reason, note, invoice_number, amount, user_name, device) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)', [mid, await outletOf(req), b.reason, b.note ?? null, b.invoiceNumber ?? null, b.amount ?? null, actorName(req), req.auth?.typ === 'user' ? req.auth.did ?? null : null])
    return { ok: true }
  })
  app.get('/drawer', admin, async (req) => rowsToCamel(await db.query('SELECT * FROM drawer_events WHERE merchant_id = $1 ORDER BY created_at DESC LIMIT 300', [merchantId(req)])))

  /* Shifts: open with a float, close with a cash count. */
  app.get('/shifts', admin, async (req) => rowsToCamel(await db.query('SELECT * FROM shifts WHERE merchant_id = $1 ORDER BY opened_at DESC LIMIT 200', [merchantId(req)])))
  app.post('/shifts/open', { preHandler: cashierRoles }, async (req, reply) => {
    const mid = merchantId(req)
    const oid = await outletOf(req)
    const b = parse(z.object({ openingCash: z.number().min(0).max(1_000_000) }), req.body)
    if (await db.maybeOne('SELECT 1 FROM shifts WHERE merchant_id = $1 AND outlet_id = $2 AND closed_at IS NULL', [mid, oid])) throw conflict('A shift is already open. Close it first.')
    const row = await db.one('INSERT INTO shifts (merchant_id, outlet_id, device_id, opened_by, opening_cash) VALUES ($1,$2,$3,$4,$5) RETURNING *', [mid, oid, req.auth?.typ === 'user' ? req.auth.did ?? null : null, actorName(req), b.openingCash])
    await publish('shift.changed', { merchantId: mid }, scope(mid, oid))
    reply.code(201)
    return toCamel(row)
  })
  app.post('/shifts/:id/close', { preHandler: cashierRoles }, async (req) => {
    const mid = merchantId(req)
    const b = parse(z.object({ countedCash: z.number().min(0).max(10_000_000), notes: z.string().max(500).optional() }), req.body)
    const shift = await db.maybeOne('SELECT * FROM shifts WHERE id = $1 AND merchant_id = $2 AND closed_at IS NULL', [id(req), mid])
    if (!shift) throw conflict('This shift is already closed')
    const sales = await db.one(
      `SELECT COALESCE(sum(total) FILTER (WHERE payment_method = 'cash'),0) AS cash, COALESCE(sum(total) FILTER (WHERE payment_method = 'card'),0) AS card, COALESCE(sum(total) FILTER (WHERE payment_method = 'qr'),0) AS qr, count(*)::int AS n
       FROM invoices WHERE merchant_id = $1 AND outlet_id = $2 AND status = 'paid' AND created_at >= $3`,
      [mid, shift.outlet_id, shift.opened_at],
    )
    const expected = round2(Number(shift.opening_cash) + sales.cash)
    const row = await db.one('UPDATE shifts SET closed_at = now(), closed_by = $2, counted_cash = $3, expected_cash = $4, cash_sales = $5, card_sales = $6, qr_sales = $7, invoice_count = $8, notes = $9 WHERE id = $1 RETURNING *', [shift.id, actorName(req), b.countedCash, expected, sales.cash, sales.card, sales.qr, sales.n, b.notes ?? null])
    await publish('shift.changed', { merchantId: mid }, scope(mid, shift.outlet_id))
    return { ...toCamel(row), difference: round2(b.countedCash - expected) }
  })
}

/* ---------------- Reports, dashboard, customers ---------------- */

async function reportRoutes(app: FastifyInstance) {
  app.get('/dashboard', admin, async (req) => {
    const mid = merchantId(req)
    const s = await getSettings(mid)
    const today = parseRange({}, s.timezone)
    const outlet = branchOf(req)
    const [sum, live, recent] = await Promise.all([
      summary(mid, today.from, today.to, today.tz, outlet),
      db.one("SELECT count(*) FILTER (WHERE status = 'pending')::int AS pending, count(*) FILTER (WHERE status IN ('accepted','preparing'))::int AS cooking, count(*) FILTER (WHERE status = 'ready')::int AS ready, count(*) FILTER (WHERE created_at > $2)::int AS today FROM orders WHERE merchant_id = $1 AND ($3::uuid IS NULL OR outlet_id = $3) AND created_at > now() - interval '24 hours'", [mid, today.from, outlet]),
      ordersWithItems('o.merchant_id = $1 AND ($2::uuid IS NULL OR o.outlet_id = $2)', [mid, outlet], 'o.created_at DESC LIMIT 12'),
    ])
    return { ...sum, live, recentOrders: recent, currency: s.currency }
  })

  app.get('/reports/summary', admin, async (req) => {
    const mid = merchantId(req)
    const s = await getSettings(mid)
    const r = parseRange(req.query as Record<string, string>, s.timezone)
    return summary(mid, r.from, r.to, r.tz, branchOf(req))
  })

  /** Kitchen times: how long orders wait and cook, per station and per dish, plus each order's timeline. */
  app.get('/reports/kitchen', admin, async (req) => {
    const mid = merchantId(req)
    await assertFeature(req, 'kds', 'Kitchen times come with the kitchen display.')
    const s = await getSettings(mid)
    const r = parseRange(req.query as Record<string, string>, s.timezone)
    return kitchenTimes(mid, r.from, r.to, branchOf(req))
  })

  /** Every branch side by side (sales in the range + live orders and open bills). Defaults to today. */
  app.get('/reports/branches', admin, async (req) => {
    const mid = merchantId(req)
    const s = await getSettings(mid)
    const r = parseRange(req.query as Record<string, string>, s.timezone)
    return branches(mid, r.from, r.to, branchOf(req))
  })

  app.get('/reports/advanced', admin, async (req) => {
    const mid = merchantId(req)
    await assertFeature(req, 'advanced_reports', 'Advanced reports are part of the Premium plan.')
    const s = await getSettings(mid)
    const r = parseRange(req.query as Record<string, string>, s.timezone)
    return advanced(mid, r.from, r.to, branchOf(req))
  })

  app.get('/reports/export', admin, async (req, reply) => {
    const mid = merchantId(req)
    const q = req.query as Record<string, string>
    const format = q.format === 'csv' ? 'csv' : 'xlsx'
    if (format === 'xlsx') await assertFeature(req, 'accounting_export', 'Excel exports for accounting are part of the Standard plan. CSV is available on every plan.')
    const s = await getSettings(mid)
    const r = parseRange(q, s.timezone)
    const out = await exportReport(mid, q.type || 'invoices', r.from, r.to, r.tz, s.currency, branchOf(req))
    const name = `${(q.type || 'invoices')}_${new Intl.DateTimeFormat('en-CA', { timeZone: r.tz }).format(r.from)}_${new Intl.DateTimeFormat('en-CA', { timeZone: r.tz }).format(r.to)}`
    if (format === 'csv') {
      reply.header('content-type', 'text/csv; charset=utf-8').header('content-disposition', `attachment; filename="${name}.csv"`)
      return out.csv
    }
    const buf = await out.workbook.xlsx.writeBuffer()
    reply.header('content-type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').header('content-disposition', `attachment; filename="${name}.xlsx"`)
    return reply.send(Buffer.from(buf as ArrayBuffer))
  })

  /* Connect add-on: customers, loyalty, feedback */
  app.get('/customers', admin, async (req) => {
    const mid = merchantId(req)
    await assertFeature(req, 'crm', 'Customers & loyalty come with the Connect Premium add-on.')
    const q = (req.query as { q?: string }).q?.trim()
    return rowsToCamel(await db.query("SELECT * FROM customers WHERE merchant_id = $1 AND ($2::text IS NULL OR name ILIKE '%' || $2 || '%' OR phone ILIKE '%' || $2 || '%') ORDER BY last_visit_at DESC NULLS LAST LIMIT 500", [mid, q || null]))
  })
  app.get('/customers/lookup', pos, async (req) => {
    const mid = merchantId(req)
    const ent = await entitlementsFor(req)
    if (!hasFeature(ent, 'crm')) return null
    const phone = String((req.query as { phone?: string }).phone ?? '').replace(/[^\d+]/g, '')
    if (phone.length < 6) return null
    const c = await db.maybeOne('SELECT * FROM customers WHERE merchant_id = $1 AND phone = $2', [mid, phone])
    return c ? toCamel(c) : null
  })
  app.put('/customers/:id', admin, async (req) => {
    const mid = merchantId(req)
    await assertFeature(req, 'crm')
    const b = parse(z.object({ name: z.string().max(80), email: z.string().email().nullish().or(z.literal('')), notes: z.string().max(500).nullish(), points: z.number().int().min(0) }).partial(), req.body)
    const set = updateSet(b, 3)
    if (!set.count) throw badRequest('Nothing to update')
    const row = await db.maybeOne(`UPDATE customers SET ${set.sql} WHERE id = $1 AND merchant_id = $2 RETURNING *`, [id(req), mid, ...set.values])
    if (!row) throw notFound('Customer not found')
    return toCamel(row)
  })
  app.get('/feedback', admin, async (req) => {
    const mid = merchantId(req)
    await assertFeature(req, 'crm', 'Feedback comes with the Connect Premium add-on.')
    const rows = await db.query('SELECT f.*, o.number AS order_number, o.table_name FROM feedback f LEFT JOIN orders o ON o.id = f.order_id WHERE f.merchant_id = $1 ORDER BY f.created_at DESC LIMIT 300', [mid])
    const avg = await db.one('SELECT COALESCE(avg(rating),0) AS avg, count(*)::int AS n FROM feedback WHERE merchant_id = $1', [mid])
    return { items: rowsToCamel(rows), average: round2(avg.avg), count: avg.n }
  })
}

/* ---------------- Internal ---------------- */

async function internalRoutes(app: FastifyInstance) {
  const internal = { preHandler: requireInternal }
  app.post('/internal/merchants', internal, async (req) => {
    const b = parse(z.object({ merchantId: z.string().uuid(), outletId: z.string().uuid(), storeName: z.string(), address: z.string().default(''), phone: z.string().default('') }), req.body)
    await db.query('INSERT INTO settings (merchant_id, store_name, address, phone) VALUES ($1,$2,$3,$4) ON CONFLICT (merchant_id) DO NOTHING', [b.merchantId, b.storeName, b.address, b.phone])
    return { ok: true }
  })
  app.delete('/internal/merchants/:id', internal, async (req) => {
    const mid = id(req)
    for (const table of ['feedback', 'shifts', 'drawer_events', 'counters', 'invoices', 'order_items', 'orders', 'bills', 'customers', 'tables', 'settings']) {
      await db.query(`DELETE FROM ${table} WHERE merchant_id = $1`, [mid])
    }
    return { ok: true }
  })
  app.get('/internal/invoices/:id', internal, async (req) => {
    const inv = await db.maybeOne('SELECT * FROM invoices WHERE id = $1', [id(req)])
    if (!inv) throw notFound('Invoice not found')
    return { invoice: toCamel(inv), settings: settingsOut(await getSettings(inv.merchant_id)) }
  })
  app.get('/internal/orders/:id', internal, async (req) => {
    const o = await orderWithItems(id(req))
    return { order: o, settings: settingsOut(await getSettings(o.merchantId)) }
  })
  app.get('/internal/settings/:id', internal, async (req) => settingsOut(await getSettings(id(req))))
  app.get('/internal/reports/daily/:id', internal, async (req) => {
    const s = await getSettings(id(req))
    const day = (req.query as { day?: string }).day
    const r = day ? parseRange({ from: `${day}T00:00:00`, to: `${day}T23:59:59` }, s.timezone) : parseRange({}, s.timezone)
    return { settings: settingsOut(s), summary: await summary(id(req), r.from, r.to, r.tz) }
  })
}

await migrate(db, MIGRATIONS)
await createService('orders', async (app) => {
  await settingsRoutes(app)
  await tableRoutes(app)
  await publicRoutes(app)
  await posRoutes(app)
  await kioskRoutes(app)
  await kitchenRoutes(app)
  await invoiceRoutes(app)
  await reportRoutes(app)
  await internalRoutes(app)
}, { bodyLimit: 3 * 1024 * 1024 })
