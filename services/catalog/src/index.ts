import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import multipart from '@fastify/multipart'
import fastifyStatic from '@fastify/static'
import {
  ADMIN_ROLES, POS_ROLES, STAFF_ROLES,
  assertFeature, badRequest, conflict, createDb, createService, env, getEntitlements, hasFeature, merchantId, migrate, notFound, parse,
  publish, requireInternal, requireMerchant, round2, rooms, rowsToCamel, toCamel, updateSet, z,
  type Channel,
} from '@rp/common'

const db = createDb('catalog')
const MIGRATIONS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../migrations')
const UPLOAD_DIR = path.join(env.dataDir, 'uploads')
fs.mkdirSync(UPLOAD_DIR, { recursive: true })

const admin = { preHandler: requireMerchant({ roles: ADMIN_ROLES }) }
const id = (req: FastifyRequest) => (req.params as { id: string }).id

async function slugOf(mid: string) {
  return (await db.maybeOne<{ slug: string }>('SELECT slug FROM restaurants WHERE merchant_id = $1', [mid]))?.slug
}

async function menuChanged(mid: string) {
  const slug = await slugOf(mid)
  await publish('menu.changed', { merchantId: mid, slug }, [rooms.merchant(mid), ...(slug ? [rooms.menu(slug)] : [])])
}

type ItemRow = Record<string, any> & { id: string; category_id: string | null; price: number; discount_percent: number | null; channels: string[] }
type GroupRow = { id: string; name: string; min_select: number; max_select: number; sort_order: number; modifiers: { id: string; name: string; priceDelta: number; isAvailable: boolean }[] }

async function modifierGroups(mid: string) {
  const groups = await db.query<GroupRow>(
    `SELECT g.*, COALESCE(json_agg(json_build_object('id', m.id, 'name', m.name, 'priceDelta', m.price_delta, 'isAvailable', m.is_available) ORDER BY m.sort_order, m.name) FILTER (WHERE m.id IS NOT NULL), '[]') AS modifiers
     FROM modifier_groups g LEFT JOIN modifiers m ON m.group_id = g.id WHERE g.merchant_id = $1 GROUP BY g.id ORDER BY g.sort_order, g.name`,
    [mid],
  )
  return groups.map((g) => ({ id: g.id, name: g.name, minSelect: g.min_select, maxSelect: g.max_select, sortOrder: g.sort_order, modifiers: g.modifiers.map((m) => ({ ...m, priceDelta: Number(m.priceDelta) })) }))
}

async function itemGroupLinks(mid: string) {
  const links = await db.query<{ item_id: string; group_id: string }>('SELECT l.item_id, l.group_id FROM item_modifier_groups l JOIN items i ON i.id = l.item_id WHERE i.merchant_id = $1 ORDER BY l.sort_order', [mid])
  const map = new Map<string, string[]>()
  for (const l of links) map.set(l.item_id, [...(map.get(l.item_id) ?? []), l.group_id])
  return map
}

/** Full menu tree. `channel` limits items to that sales channel and hides unavailable categories. */
async function menuTree(mid: string, opts: { channel?: Channel | 'ALL'; includeHidden?: boolean } = {}) {
  const [categories, items, groups, links] = await Promise.all([
    db.query('SELECT * FROM categories WHERE merchant_id = $1 ORDER BY sort_order, name', [mid]),
    db.query<ItemRow>('SELECT * FROM items WHERE merchant_id = $1 ORDER BY sort_order, name', [mid]),
    modifierGroups(mid),
    itemGroupLinks(mid),
  ])
  const channel = opts.channel && opts.channel !== 'ALL' ? (opts.channel === 'MOBILE' ? 'POS' : opts.channel) : null
  const shown = items.filter((i) => !channel || i.channels.includes(channel))
  const toItem = (i: ItemRow) => ({ ...toCamel(i), price: Number(i.price), priceMax: i.price_max == null ? null : Number(i.price_max), modifierGroupIds: links.get(i.id) ?? [] })
  const cats = categories
    .filter((c) => opts.includeHidden || c.is_visible)
    .map((c) => ({ ...toCamel(c), items: shown.filter((i) => i.category_id === c.id).map(toItem) }))
  const uncategorised = shown.filter((i) => !i.category_id).map(toItem)
  if (uncategorised.length) cats.push({ id: 'uncategorised', name: 'Other', description: null, imageUrl: null, emoji: '🍽️', color: '#94a3b8', sortOrder: 9999, isVisible: true, items: uncategorised } as never)
  return { categories: cats, modifierGroups: groups }
}

async function activePromotions(mid: string, where: 'menu' | 'display' | 'kiosk') {
  return rowsToCamel(
    await db.query(
      `SELECT * FROM promotions WHERE merchant_id = $1 AND is_active AND ${where === 'menu' ? 'show_on_menu' : where === 'kiosk' ? 'show_on_kiosk' : 'show_on_display'}
       AND (starts_at IS NULL OR starts_at <= now()) AND (ends_at IS NULL OR ends_at >= now()) ORDER BY sort_order, created_at`,
      [mid],
    ),
  )
}

/* ---------------- Public (guest QR menu) ---------------- */

async function publicRoutes(app: FastifyInstance) {
  app.get('/public/menu/:slug', async (req, reply) => {
    const slug = (req.params as { slug: string }).slug
    const r = await db.maybeOne('SELECT * FROM restaurants WHERE slug = $1', [slug])
    if (!r || !r.published) throw notFound('This menu is not available')
    const ent = await getEntitlements(r.merchant_id).catch(() => null)
    if (!ent?.active || !hasFeature(ent, 'qr_menu_view')) throw notFound('This menu is not available right now')
    const [tree, promotions] = await Promise.all([menuTree(r.merchant_id, { channel: 'QR' }), activePromotions(r.merchant_id, 'menu')])
    reply.header('cache-control', 'public, max-age=15')
    const { merchant_id, created_at, updated_at, ...rest } = r
    return {
      ...toCamel(rest),
      merchantId: merchant_id,
      menuViewMode: 'CARDS',
      embedPdfMenus: false,
      categories: tree.categories.filter((c) => c.items.length),
      modifierGroups: tree.modifierGroups,
      promotions: promotions.map((p: any) => ({ id: p.id, title: p.title, description: p.description, discountLabel: p.discountLabel || p.emoji, promoCode: p.promoCode, endsAt: p.endsAt })),
      ordering: { qrOrdering: hasFeature(ent, 'qr_ordering'), onlinePayments: hasFeature(ent, 'online_payments'), crm: hasFeature(ent, 'crm') },
    }
  })

  app.register(fastifyStatic, { root: UPLOAD_DIR, prefix: '/uploads/', decorateReply: false, maxAge: '30d', immutable: true })
}

/* ---------------- Admin portal ---------------- */

const appearance = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().max(500).nullable(),
  logoUrl: z.string().max(2000).nullable(),
  coverImageUrl: z.string().max(2000).nullable(),
  coverImageEnabled: z.boolean(),
  menuHeaderImageUrl: z.string().max(2000).nullable(),
  menuHeaderImageEnabled: z.boolean(),
  menuBackgroundUrl: z.string().max(2000).nullable(),
  menuBackgroundImageEnabled: z.boolean(),
  menuBackgroundOpacity: z.number().min(0).max(1),
  dishLayout: z.enum(['LIST', 'GRID', 'COMPACT']),
  dishGridColumns: z.union([z.literal(2), z.literal(3)]),
  categoryPosition: z.enum(['TOP', 'BOTTOM', 'SIDE']),
  categoryStyle: z.enum(['PILL', 'CIRCLE']),
  categoryImages: z.boolean(),
  menuFontSize: z.enum(['SMALL', 'MEDIUM', 'LARGE']),
  dishImageSize: z.enum(['SMALL', 'MEDIUM', 'LARGE']),
  featuredCardStyle: z.enum(['CARD', 'OVERLAY', 'ROUND']),
  featuredCardSize: z.enum(['XSMALL', 'SMALL', 'MEDIUM']),
  menuTheme: z.enum(['CLASSIC', 'AURORA', 'GRAPHIC']),
  accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a hex colour like #f97316'),
  currency: z.string().length(3).toUpperCase(),
  published: z.boolean(),
  kioskHeadline: z.string().max(80),
  kioskImageUrl: z.string().max(2000).nullable(),
}).partial()

const categoryBody = z.object({ name: z.string().trim().min(1).max(60), description: z.string().max(300).nullish(), imageUrl: z.string().max(2000).nullish(), emoji: z.string().max(8).optional(), color: z.string().max(20).optional(), sortOrder: z.number().int().optional(), isVisible: z.boolean().optional() })

const itemBody = z.object({
  categoryId: z.string().uuid().nullish(),
  name: z.string().trim().min(1).max(80),
  description: z.string().max(500).nullish(),
  price: z.number().min(0).max(1_000_000),
  priceMax: z.number().min(0).nullish(),
  priceUnit: z.enum(['ITEM', 'SET', 'PIECE']).optional(),
  cost: z.number().min(0).optional(),
  sku: z.string().max(40).nullish(),
  barcode: z.string().max(60).nullish(),
  imageUrl: z.string().max(2000).nullish(),
  emoji: z.string().max(8).optional(),
  color: z.string().max(20).optional(),
  tags: z.array(z.string().max(30)).max(10).optional(),
  isAvailable: z.boolean().optional(),
  isChefSpecial: z.boolean().optional(),
  isSpicy: z.boolean().optional(),
  isPopular: z.boolean().optional(),
  isVegetarian: z.boolean().optional(),
  discountPercent: z.number().int().min(0).max(100).nullish(),
  channels: z.array(z.enum(['POS', 'QR', 'KIOSK'])).optional(),
  station: z.string().trim().max(30).optional(),
  trackStock: z.boolean().optional(),
  stock: z.number().int().optional(),
  lowStock: z.number().int().min(0).optional(),
  sortOrder: z.number().int().optional(),
  modifierGroupIds: z.array(z.string().uuid()).max(20).optional(),
})

async function setItemGroups(mid: string, itemId: string, groupIds: string[] | undefined) {
  if (!groupIds) return
  await db.tx(async (t) => {
    await t.query('DELETE FROM item_modifier_groups WHERE item_id = $1', [itemId])
    for (const [i, gid] of groupIds.entries()) {
      const ok = await t.maybeOne('SELECT 1 FROM modifier_groups WHERE id = $1 AND merchant_id = $2', [gid, mid])
      if (ok) await t.query('INSERT INTO item_modifier_groups (item_id, group_id, sort_order) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [itemId, gid, i])
    }
  })
}

async function checkCategory(mid: string, categoryId: string | null | undefined) {
  if (categoryId && !(await db.maybeOne('SELECT 1 FROM categories WHERE id = $1 AND merchant_id = $2', [categoryId, mid]))) throw badRequest('Category not found')
}

async function adminRoutes(app: FastifyInstance) {
  app.get('/restaurant', { preHandler: requireMerchant({ roles: STAFF_ROLES, devices: [] }) }, async (req) => {
    const r = await db.maybeOne('SELECT * FROM restaurants WHERE merchant_id = $1', [merchantId(req)])
    if (!r) throw notFound('Restaurant profile missing')
    return toCamel(r)
  })

  app.put('/restaurant', admin, async (req) => {
    const mid = merchantId(req)
    const body = parse(appearance, req.body)
    const set = updateSet(body, 2)
    if (!set.count) throw badRequest('Nothing to update')
    const row = await db.one(`UPDATE restaurants SET ${set.sql}, updated_at = now() WHERE merchant_id = $1 RETURNING *`, [mid, ...set.values])
    await menuChanged(mid)
    return toCamel(row)
  })

  app.get('/admin/menu', admin, async (req) => menuTree(merchantId(req), { channel: 'ALL', includeHidden: true }))

  /* Categories */
  app.post('/categories', admin, async (req, reply) => {
    const mid = merchantId(req)
    const body = parse(categoryBody, req.body)
    const order = body.sortOrder ?? (await db.one<{ n: number }>('SELECT COALESCE(max(sort_order), 0) + 1 AS n FROM categories WHERE merchant_id = $1', [mid])).n
    const row = await db.one('INSERT INTO categories (merchant_id, name, description, image_url, emoji, color, sort_order, is_visible) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *', [mid, body.name, body.description ?? null, body.imageUrl ?? null, body.emoji ?? '🍽️', body.color ?? '#f97316', order, body.isVisible ?? true])
    await menuChanged(mid)
    reply.code(201)
    return toCamel(row)
  })
  app.put('/categories/:id', admin, async (req) => {
    const mid = merchantId(req)
    const set = updateSet(parse(categoryBody.partial(), req.body), 3)
    if (!set.count) throw badRequest('Nothing to update')
    const row = await db.maybeOne(`UPDATE categories SET ${set.sql}, updated_at = now() WHERE id = $1 AND merchant_id = $2 RETURNING *`, [id(req), mid, ...set.values])
    if (!row) throw notFound('Category not found')
    await menuChanged(mid)
    return toCamel(row)
  })
  app.delete('/categories/:id', admin, async (req) => {
    const mid = merchantId(req)
    const q = req.query as { deleteItems?: string }
    await db.tx(async (t) => {
      if (q.deleteItems === '1') await t.query('DELETE FROM items WHERE category_id = $1 AND merchant_id = $2', [id(req), mid])
      const row = await t.maybeOne('DELETE FROM categories WHERE id = $1 AND merchant_id = $2 RETURNING id', [id(req), mid])
      if (!row) throw notFound('Category not found')
    })
    await menuChanged(mid)
    return { ok: true }
  })
  app.post('/categories/reorder', admin, async (req) => {
    const mid = merchantId(req)
    const { ids } = parse(z.object({ ids: z.array(z.string().uuid()).max(500) }), req.body)
    await db.tx(async (t) => {
      for (const [i, cid] of ids.entries()) await t.query('UPDATE categories SET sort_order = $3 WHERE id = $1 AND merchant_id = $2', [cid, mid, i])
    })
    await menuChanged(mid)
    return { ok: true }
  })

  /* Items */
  app.post('/items', admin, async (req, reply) => {
    const mid = merchantId(req)
    const { modifierGroupIds, ...body } = parse(itemBody, req.body)
    await checkCategory(mid, body.categoryId)
    const order = body.sortOrder ?? (await db.one<{ n: number }>('SELECT COALESCE(max(sort_order), 0) + 1 AS n FROM items WHERE merchant_id = $1 AND category_id IS NOT DISTINCT FROM $2', [mid, body.categoryId ?? null])).n
    const data = { merchantId: mid, ...body, sortOrder: order, sku: body.sku || null }
    const cols = Object.keys(data).map((k) => k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`))
    const row = await db.one(`INSERT INTO items (${cols.join(',')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(',')}) RETURNING *`, Object.values(data))
    await setItemGroups(mid, row.id, modifierGroupIds)
    await menuChanged(mid)
    reply.code(201)
    return toCamel(row)
  })
  app.put('/items/:id', admin, async (req) => {
    const mid = merchantId(req)
    const { modifierGroupIds, ...body } = parse(itemBody.partial(), req.body)
    await checkCategory(mid, body.categoryId)
    if (body.sku === '') body.sku = null
    const set = updateSet(body, 3)
    let row
    if (set.count) row = await db.maybeOne(`UPDATE items SET ${set.sql}, updated_at = now() WHERE id = $1 AND merchant_id = $2 RETURNING *`, [id(req), mid, ...set.values])
    else row = await db.maybeOne('SELECT * FROM items WHERE id = $1 AND merchant_id = $2', [id(req), mid])
    if (!row) throw notFound('Dish not found')
    await setItemGroups(mid, row.id, modifierGroupIds)
    await menuChanged(mid)
    return toCamel(row)
  })
  app.delete('/items/:id', admin, async (req) => {
    const mid = merchantId(req)
    const row = await db.maybeOne('DELETE FROM items WHERE id = $1 AND merchant_id = $2 RETURNING id', [id(req), mid])
    if (!row) throw notFound('Dish not found')
    await menuChanged(mid)
    return { ok: true }
  })
  app.post('/items/reorder', admin, async (req) => {
    const mid = merchantId(req)
    const { ids } = parse(z.object({ ids: z.array(z.string().uuid()).max(2000) }), req.body)
    await db.tx(async (t) => {
      for (const [i, iid] of ids.entries()) await t.query('UPDATE items SET sort_order = $3 WHERE id = $1 AND merchant_id = $2', [iid, mid, i])
    })
    await menuChanged(mid)
    return { ok: true }
  })

  /** POS staff can mark a dish sold out ("86") without admin access. */
  app.patch('/items/:id/availability', { preHandler: requireMerchant({ roles: [...POS_ROLES, 'kitchen'] }) }, async (req) => {
    const mid = merchantId(req)
    const { isAvailable } = parse(z.object({ isAvailable: z.boolean() }), req.body)
    const row = await db.maybeOne('UPDATE items SET is_available = $3, updated_at = now() WHERE id = $1 AND merchant_id = $2 RETURNING *', [id(req), mid, isAvailable])
    if (!row) throw notFound('Dish not found')
    await menuChanged(mid)
    return toCamel(row)
  })

  app.patch('/items/:id/stock', admin, async (req) => {
    const mid = merchantId(req)
    const { adjust, set } = parse(z.object({ adjust: z.number().int().optional(), set: z.number().int().optional() }), req.body)
    if (adjust === undefined && set === undefined) throw badRequest('Give a stock adjustment')
    const row = await db.maybeOne(
      set !== undefined ? 'UPDATE items SET stock = $3, track_stock = true, updated_at = now() WHERE id = $1 AND merchant_id = $2 RETURNING *' : 'UPDATE items SET stock = stock + $3, track_stock = true, updated_at = now() WHERE id = $1 AND merchant_id = $2 RETURNING *',
      [id(req), mid, set ?? adjust],
    )
    if (!row) throw notFound('Dish not found')
    await menuChanged(mid)
    return toCamel(row)
  })

  app.get('/inventory', admin, async (req) => {
    const mid = merchantId(req)
    await assertFeature(req, 'inventory', 'Inventory needs the Inventory Premium add-on.')
    return rowsToCamel(await db.query('SELECT i.id, i.name, i.sku, i.stock, i.low_stock, i.track_stock, i.cost, i.price, c.name AS category_name FROM items i LEFT JOIN categories c ON c.id = i.category_id WHERE i.merchant_id = $1 ORDER BY (i.track_stock AND i.stock <= i.low_stock) DESC, i.name', [mid]))
  })

  /* Modifier groups */
  const groupBody = z.object({ name: z.string().trim().min(1).max(60), minSelect: z.number().int().min(0).max(20), maxSelect: z.number().int().min(1).max(20), sortOrder: z.number().int().optional(), modifiers: z.array(z.object({ id: z.string().uuid().optional(), name: z.string().trim().min(1).max(60), priceDelta: z.number().min(-10000).max(10000), isAvailable: z.boolean().optional() })).max(50) })
  app.get('/modifier-groups', admin, async (req) => modifierGroups(merchantId(req)))
  async function saveGroup(mid: string, gid: string | null, body: z.infer<typeof groupBody>) {
    if (body.minSelect > body.maxSelect) throw badRequest('Minimum cannot be more than maximum')
    return db.tx(async (t) => {
      const g = gid
        ? await t.maybeOne('UPDATE modifier_groups SET name = $3, min_select = $4, max_select = $5, sort_order = COALESCE($6, sort_order) WHERE id = $1 AND merchant_id = $2 RETURNING *', [gid, mid, body.name, body.minSelect, body.maxSelect, body.sortOrder ?? null])
        : await t.one('INSERT INTO modifier_groups (merchant_id, name, min_select, max_select, sort_order) VALUES ($1,$2,$3,$4,$5) RETURNING *', [mid, body.name, body.minSelect, body.maxSelect, body.sortOrder ?? 0])
      if (!g) throw notFound('Modifier group not found')
      const keep = body.modifiers.map((m) => m.id).filter(Boolean)
      await t.query('DELETE FROM modifiers WHERE group_id = $1 AND NOT (id = ANY($2::uuid[]))', [g.id, keep])
      for (const [i, m] of body.modifiers.entries()) {
        if (m.id) await t.query('UPDATE modifiers SET name = $3, price_delta = $4, is_available = $5, sort_order = $6 WHERE id = $1 AND group_id = $2', [m.id, g.id, m.name, m.priceDelta, m.isAvailable ?? true, i])
        else await t.query('INSERT INTO modifiers (group_id, name, price_delta, is_available, sort_order) VALUES ($1,$2,$3,$4,$5)', [g.id, m.name, m.priceDelta, m.isAvailable ?? true, i])
      }
      return g
    })
  }
  app.post('/modifier-groups', admin, async (req, reply) => {
    const mid = merchantId(req)
    const g = await saveGroup(mid, null, parse(groupBody, req.body))
    await menuChanged(mid)
    reply.code(201)
    return toCamel(g)
  })
  app.put('/modifier-groups/:id', admin, async (req) => {
    const mid = merchantId(req)
    const g = await saveGroup(mid, id(req), parse(groupBody, req.body))
    await menuChanged(mid)
    return toCamel(g)
  })
  app.delete('/modifier-groups/:id', admin, async (req) => {
    const mid = merchantId(req)
    await db.query('DELETE FROM modifier_groups WHERE id = $1 AND merchant_id = $2', [id(req), mid])
    await menuChanged(mid)
    return { ok: true }
  })

  /* Promotions */
  const promoBody = z.object({ title: z.string().trim().min(2).max(80), description: z.string().max(500).nullish(), discountLabel: z.string().max(40).optional(), promoCode: z.string().max(30).nullish(), imageUrl: z.string().max(2000).nullish(), emoji: z.string().max(8).optional(), color: z.string().max(20).optional(), showOnMenu: z.boolean().optional(), showOnDisplay: z.boolean().optional(), showOnKiosk: z.boolean().optional(), startsAt: z.coerce.date().nullish(), endsAt: z.coerce.date().nullish(), isActive: z.boolean().optional(), sortOrder: z.number().int().optional() })
  app.get('/promotions', admin, async (req) => rowsToCamel(await db.query('SELECT * FROM promotions WHERE merchant_id = $1 ORDER BY sort_order, created_at DESC', [merchantId(req)])))
  app.post('/promotions', admin, async (req, reply) => {
    const mid = merchantId(req)
    const b = parse(promoBody, req.body)
    const row = await db.one('INSERT INTO promotions (merchant_id, title, description, discount_label, promo_code, image_url, emoji, color, show_on_menu, show_on_display, show_on_kiosk, starts_at, ends_at, is_active, sort_order) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING *', [mid, b.title, b.description ?? null, b.discountLabel ?? '', b.promoCode ?? null, b.imageUrl ?? null, b.emoji ?? '🎉', b.color ?? '#f97316', b.showOnMenu ?? true, b.showOnDisplay ?? true, b.showOnKiosk ?? true, b.startsAt ?? null, b.endsAt ?? null, b.isActive ?? true, b.sortOrder ?? 0])
    await menuChanged(mid)
    reply.code(201)
    return toCamel(row)
  })
  app.put('/promotions/:id', admin, async (req) => {
    const mid = merchantId(req)
    const set = updateSet(parse(promoBody.partial(), req.body), 3)
    if (!set.count) throw badRequest('Nothing to update')
    const row = await db.maybeOne(`UPDATE promotions SET ${set.sql} WHERE id = $1 AND merchant_id = $2 RETURNING *`, [id(req), mid, ...set.values])
    if (!row) throw notFound('Promotion not found')
    await menuChanged(mid)
    return toCamel(row)
  })
  app.delete('/promotions/:id', admin, async (req) => {
    const mid = merchantId(req)
    await db.query('DELETE FROM promotions WHERE id = $1 AND merchant_id = $2', [id(req), mid])
    await menuChanged(mid)
    return { ok: true }
  })

  /* Uploads */
  await app.register(multipart, { limits: { fileSize: 8 * 1024 * 1024, files: 1 } })
  app.post('/uploads', admin, async (req, reply) => {
    const mid = merchantId(req)
    const file = await req.file()
    if (!file) throw badRequest('Choose an image to upload')
    const ext = ({ 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/avif': 'avif', 'image/gif': 'gif', 'image/svg+xml': 'svg' } as Record<string, string>)[file.mimetype]
    if (!ext || ext === 'svg') throw badRequest('Upload a JPG, PNG, WebP, AVIF or GIF image')
    const dir = path.join(UPLOAD_DIR, mid)
    fs.mkdirSync(dir, { recursive: true })
    const name = `${crypto.randomUUID()}.${ext}`
    const target = path.join(dir, name)
    await pipeline(file.file, fs.createWriteStream(target))
    if (file.file.truncated) {
      fs.rmSync(target, { force: true })
      throw badRequest('Images must be 8 MB or smaller')
    }
    const size = fs.statSync(target).size
    await db.query('INSERT INTO uploads (merchant_id, file_name, mime, size) VALUES ($1,$2,$3,$4)', [mid, name, file.mimetype, size])
    reply.code(201)
    return { url: `/api/catalog/uploads/${mid}/${name}`, size }
  })
}

/* ---------------- POS / kiosk / devices ---------------- */

async function deviceRoutes(app: FastifyInstance) {
  /** Menu for selling screens. Devices (kiosk) and signed-in staff can read it. */
  app.get('/menu', { preHandler: requireMerchant({ roles: STAFF_ROLES, devices: [] }) }, async (req) => {
    const mid = merchantId(req)
    const q = req.query as { channel?: string }
    const a = req.auth!
    const channel = (q.channel as Channel) ?? (a.typ === 'device' && a.dtype === 'KIOSK' ? 'KIOSK' : 'POS')
    const [restaurant, tree, promotions] = await Promise.all([db.one('SELECT * FROM restaurants WHERE merchant_id = $1', [mid]), menuTree(mid, { channel }), activePromotions(mid, channel === 'KIOSK' ? 'kiosk' : 'display')])
    return { restaurant: toCamel(restaurant), ...tree, promotions }
  })
}

/* ---------------- Internal ---------------- */

const resolveBody = z.object({
  merchantId: z.string().uuid(),
  channel: z.enum(['POS', 'QR', 'KIOSK', 'MOBILE']),
  lines: z.array(z.object({ itemId: z.string(), qty: z.number().int().min(1).max(999), modifierIds: z.array(z.string()).max(30).default([]), note: z.string().max(200).nullish() })).min(1).max(200),
})

export type ResolvedLine = { itemId: string; name: string; categoryId: string | null; qty: number; basePrice: number; unitPrice: number; modifiers: { id: string; name: string; priceDelta: number }[]; total: number; cost: number; station: string; trackStock: boolean; note: string | null }

async function internalRoutes(app: FastifyInstance) {
  const internal = { preHandler: requireInternal }

  app.post('/internal/restaurants', internal, async (req) => {
    const b = parse(z.object({ merchantId: z.string().uuid(), slug: z.string(), name: z.string() }), req.body)
    await db.query('INSERT INTO restaurants (merchant_id, slug, name) VALUES ($1,$2,$3) ON CONFLICT (merchant_id) DO NOTHING', [b.merchantId, b.slug, b.name])
    return { ok: true }
  })
  app.patch('/internal/restaurants/:id', internal, async (req) => {
    const b = parse(z.object({ name: z.string().trim().min(1) }), req.body)
    await db.query('UPDATE restaurants SET name = $2, updated_at = now() WHERE merchant_id = $1', [id(req), b.name])
    await menuChanged(id(req))
    return { ok: true }
  })
  app.get('/internal/restaurants/:id', internal, async (req) => {
    const r = await db.maybeOne('SELECT merchant_id, slug, name, logo_url, accent_color, currency FROM restaurants WHERE merchant_id = $1', [id(req)])
    if (!r) throw notFound('Restaurant not found')
    return toCamel(r)
  })
  app.get('/internal/restaurants/by-slug/:slug', internal, async (req) => {
    const r = await db.maybeOne('SELECT merchant_id, slug, name, logo_url, accent_color, currency, published FROM restaurants WHERE slug = $1', [(req.params as { slug: string }).slug])
    if (!r) throw notFound('Restaurant not found')
    return toCamel(r)
  })
  app.delete('/internal/merchants/:id', internal, async (req) => {
    await db.query('DELETE FROM restaurants WHERE merchant_id = $1', [id(req)])
    return { ok: true }
  })

  /** Prices cart lines from the catalogue (the client never decides prices) and validates modifiers. */
  app.post('/internal/resolve', internal, async (req) => {
    const b = parse(resolveBody, req.body)
    const channel = b.channel === 'MOBILE' ? 'POS' : b.channel
    const itemIds = [...new Set(b.lines.map((l) => l.itemId))]
    const items = await db.query<ItemRow>('SELECT * FROM items WHERE merchant_id = $1 AND id = ANY($2::uuid[])', [b.merchantId, itemIds.filter((x) => /^[0-9a-f-]{36}$/i.test(x))])
    const byId = new Map(items.map((i) => [i.id, i]))
    const groups = await modifierGroups(b.merchantId)
    const links = await itemGroupLinks(b.merchantId)
    const lines: ResolvedLine[] = b.lines.map((l) => {
      const item = byId.get(l.itemId)
      if (!item) throw badRequest('A dish in the order is no longer on the menu')
      if (!item.is_available) throw conflict(`${item.name} is sold out`)
      if (!item.channels.includes(channel)) throw badRequest(`${item.name} is not available here`)
      if (item.track_stock && item.stock < l.qty) throw conflict(item.stock > 0 ? `Only ${item.stock} × ${item.name} left` : `${item.name} is sold out`)
      const itemGroups = groups.filter((g) => (links.get(item.id) ?? []).includes(g.id))
      const chosen: ResolvedLine['modifiers'] = []
      for (const g of itemGroups) {
        const picked = g.modifiers.filter((m) => l.modifierIds.includes(m.id))
        if (picked.length < g.minSelect) throw badRequest(`Choose ${g.minSelect === 1 ? 'an option' : `${g.minSelect} options`} for "${g.name}" on ${item.name}`)
        if (picked.length > g.maxSelect) throw badRequest(`Choose at most ${g.maxSelect} for "${g.name}" on ${item.name}`)
        for (const m of picked) {
          if (!m.isAvailable) throw conflict(`${m.name} is not available right now`)
          chosen.push({ id: m.id, name: m.name, priceDelta: m.priceDelta })
        }
      }
      const unknown = l.modifierIds.filter((mid) => !chosen.some((c) => c.id === mid))
      if (unknown.length) throw badRequest(`Some options chosen for ${item.name} are no longer available`)
      const base = item.discount_percent ? round2((Number(item.price) * (100 - item.discount_percent)) / 100) : Number(item.price)
      const unit = round2(base + chosen.reduce((s, m) => s + m.priceDelta, 0))
      return { itemId: item.id, name: item.name, categoryId: item.category_id, qty: l.qty, basePrice: base, unitPrice: unit, modifiers: chosen, total: round2(unit * l.qty), cost: Number(item.cost) || 0, station: item.station, trackStock: item.track_stock, note: l.note ?? null }
    })
    return { lines }
  })

  /** All-or-nothing stock decrement for dishes that track stock. */
  app.post('/internal/stock/reserve', internal, async (req) => {
    const b = parse(z.object({ merchantId: z.string().uuid(), lines: z.array(z.object({ itemId: z.string().uuid(), qty: z.number().int() })) }), req.body)
    const changedItems = await db.tx(async (t) => {
      const touched: string[] = []
      for (const l of b.lines) {
        const r = await t.query('UPDATE items SET stock = stock - $3, is_available = CASE WHEN stock - $3 <= 0 THEN false ELSE is_available END WHERE id = $1 AND merchant_id = $2 AND track_stock AND stock >= $3 RETURNING id', [l.itemId, b.merchantId, l.qty])
        if (!r.length) {
          const item = await t.maybeOne('SELECT name, track_stock, stock FROM items WHERE id = $1', [l.itemId])
          if (item?.track_stock) throw conflict(`Not enough stock for ${item.name} (${item.stock} left)`)
        } else touched.push(l.itemId)
      }
      return touched
    })
    if (changedItems.length) await menuChanged(b.merchantId)
    return { ok: true }
  })
  app.post('/internal/stock/release', internal, async (req) => {
    const b = parse(z.object({ merchantId: z.string().uuid(), lines: z.array(z.object({ itemId: z.string().uuid(), qty: z.number().int() })) }), req.body)
    let touched = 0
    for (const l of b.lines) {
      const r = await db.query('UPDATE items SET stock = stock + $3, is_available = CASE WHEN stock + $3 > 0 THEN true ELSE is_available END WHERE id = $1 AND merchant_id = $2 AND track_stock RETURNING id', [l.itemId, b.merchantId, l.qty])
      touched += r.length
    }
    if (touched) await menuChanged(b.merchantId)
    return { ok: true }
  })

  /** Seeds a menu in one call (used by the demo seed and "import menu"). */
  app.post('/internal/import', internal, async (req) => {
    const b = parse(z.object({ merchantId: z.string().uuid(), categories: z.array(z.object({ name: z.string(), emoji: z.string().optional(), imageUrl: z.string().nullish(), items: z.array(itemBody.omit({ categoryId: true, modifierGroupIds: true }).extend({ modifierGroups: z.array(z.string()).optional() })) })), modifierGroups: z.array(groupBodyForImport).default([]), appearance: appearance.optional() }), req.body)
    const result = await db.tx(async (t) => {
      const groupIds = new Map<string, string>()
      for (const g of b.modifierGroups) {
        const row = await t.one('INSERT INTO modifier_groups (merchant_id, name, min_select, max_select) VALUES ($1,$2,$3,$4) RETURNING id', [b.merchantId, g.name, g.minSelect, g.maxSelect])
        for (const [i, m] of g.modifiers.entries()) await t.query('INSERT INTO modifiers (group_id, name, price_delta, sort_order) VALUES ($1,$2,$3,$4)', [row.id, m.name, m.priceDelta, i])
        groupIds.set(g.name, row.id)
      }
      let count = 0
      for (const [ci, c] of b.categories.entries()) {
        const cat = await t.one('INSERT INTO categories (merchant_id, name, emoji, image_url, sort_order) VALUES ($1,$2,$3,$4,$5) RETURNING id', [b.merchantId, c.name, c.emoji ?? '🍽️', c.imageUrl ?? null, ci])
        for (const [ii, it] of c.items.entries()) {
          const row = await t.one(
            'INSERT INTO items (merchant_id, category_id, name, description, price, price_max, price_unit, image_url, emoji, tags, is_chef_special, is_spicy, is_popular, is_vegetarian, discount_percent, station, sort_order, cost) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING id',
            [b.merchantId, cat.id, it.name, it.description ?? null, it.price, it.priceMax ?? null, it.priceUnit ?? 'ITEM', it.imageUrl ?? null, it.emoji ?? c.emoji ?? '🍽️', it.tags ?? [], !!it.isChefSpecial, !!it.isSpicy, !!it.isPopular, !!it.isVegetarian, it.discountPercent ?? null, it.station ?? 'kitchen', ii, it.cost ?? 0],
          )
          for (const [gi, gname] of (it.modifierGroups ?? []).entries()) {
            const gid = groupIds.get(gname)
            if (gid) await t.query('INSERT INTO item_modifier_groups (item_id, group_id, sort_order) VALUES ($1,$2,$3)', [row.id, gid, gi])
          }
          count++
        }
      }
      return count
    })
    if (b.appearance) {
      const set = updateSet(b.appearance, 2)
      if (set.count) await db.query(`UPDATE restaurants SET ${set.sql} WHERE merchant_id = $1`, [b.merchantId, ...set.values])
    }
    await menuChanged(b.merchantId)
    return { ok: true, items: result }
  })
}

const groupBodyForImport = z.object({ name: z.string(), minSelect: z.number().int(), maxSelect: z.number().int(), modifiers: z.array(z.object({ name: z.string(), priceDelta: z.number() })) })

await migrate(db, MIGRATIONS)
await createService('catalog', async (app) => {
  await publicRoutes(app)
  await adminRoutes(app)
  await deviceRoutes(app)
  await internalRoutes(app)
}, { bodyLimit: 4 * 1024 * 1024 })
