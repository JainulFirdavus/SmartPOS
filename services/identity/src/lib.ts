import crypto from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import bcrypt from 'bcryptjs'
import type { FastifyRequest } from 'fastify'
import { callService, createDb, env, publish, rooms, slugify, toCamel, type Role, type UserClaims } from '@rp/common'

export const db = createDb('identity')
export const MIGRATIONS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../migrations')

export const hashSecret = (s: string) => bcrypt.hash(s, 10)
export const checkSecret = (s: string, hash: string | null) => (hash ? bcrypt.compare(s, hash) : Promise.resolve(false))
export const pinLookup = (merchantId: string, pin: string) => crypto.createHmac('sha256', env.jwtSecret).update(`${merchantId}:${pin}`).digest('hex')

export type UserRow = {
  id: string
  merchant_id: string | null
  outlet_id: string | null
  name: string
  email: string | null
  phone: string | null
  password_hash: string | null
  pin_hash: string | null
  role: Role
  color: string
  is_active: boolean
  last_login_at: Date | null
  created_at: Date
}

/** Public shape of a user (never includes hashes). */
export function publicUser(u: UserRow) {
  const { password_hash, pin_hash, ...rest } = u as UserRow & { pin_lookup?: string }
  delete (rest as { pin_lookup?: string }).pin_lookup
  return { ...toCamel(rest), hasPassword: !!password_hash, hasPin: !!pin_hash }
}

export function userClaims(u: UserRow, extra: Partial<UserClaims> = {}): UserClaims {
  return { typ: 'user', sub: u.id, name: u.name, role: u.role, mid: u.merchant_id, oid: u.outlet_id, ...extra }
}

export async function audit(req: FastifyRequest | null, action: string, opts: { merchantId?: string | null; target?: string; meta?: unknown; actorId?: string | null; actorName?: string } = {}) {
  const a = req?.auth
  await db
    .query('INSERT INTO audit_logs (merchant_id, actor_id, actor_name, action, target, meta, ip) VALUES ($1,$2,$3,$4,$5,$6,$7)', [
      opts.merchantId ?? a?.mid ?? null,
      opts.actorId ?? (a?.typ === 'user' ? (a.imp ?? a.sub) : null),
      opts.actorName ?? (a ? (a.typ === 'device' ? `${a.name} (device)` : a.name) : 'system'),
      action,
      opts.target ?? null,
      JSON.stringify(opts.meta ?? {}),
      req?.ip ?? null,
    ])
    .catch((err) => console.error('[identity] audit failed', err.message))
}

export async function uniqueSlug(name: string) {
  const base = slugify(name)
  for (let i = 0; i < 50; i++) {
    const slug = i === 0 ? base : `${base}-${i + 1}`
    const taken = await db.maybeOne('SELECT 1 FROM merchants WHERE slug = $1', [slug])
    if (!taken) return slug
  }
  return `${base}-${crypto.randomBytes(3).toString('hex')}`
}

export type NewMerchant = {
  restaurantName: string
  ownerName: string
  email: string
  password: string
  phone?: string
  planCode?: string
  cycle?: 'monthly' | 'yearly'
  status?: 'trial' | 'active'
  address?: string
}

/**
 * Creates a merchant with its first outlet and owner, then asks billing, catalog and orders to set up their side.
 * If any service fails the merchant is removed again so a retry starts clean.
 */
export async function createMerchant(input: NewMerchant, req: FastifyRequest | null) {
  const email = input.email.trim().toLowerCase()
  if (await db.maybeOne('SELECT 1 FROM users WHERE lower(email) = $1', [email])) {
    throw Object.assign(new Error('An account with this email already exists. Sign in instead.'), { statusCode: 409 })
  }
  const slug = await uniqueSlug(input.restaurantName)
  const passwordHash = await hashSecret(input.password)
  const created = await db.tx(async (t) => {
    const merchant = await t.one<{ id: string; slug: string; name: string }>(
      'INSERT INTO merchants (slug, name, email, phone, address) VALUES ($1,$2,$3,$4,$5) RETURNING *',
      [slug, input.restaurantName.trim(), email, input.phone ?? null, input.address ?? null],
    )
    const outlet = await t.one<{ id: string }>('INSERT INTO outlets (merchant_id, name, address, phone) VALUES ($1,$2,$3,$4) RETURNING *', [merchant.id, 'Main outlet', input.address ?? null, input.phone ?? null])
    const owner = await t.one<UserRow>(
      "INSERT INTO users (merchant_id, name, email, phone, password_hash, role) VALUES ($1,$2,$3,$4,$5,'owner') RETURNING *",
      [merchant.id, input.ownerName.trim(), email, input.phone ?? null, passwordHash],
    )
    return { merchant, outlet, owner }
  })

  try {
    await callService('billing', '/internal/subscriptions', { body: { merchantId: created.merchant.id, planCode: input.planCode ?? 'premium', cycle: input.cycle ?? 'monthly', status: input.status ?? 'trial' } })
    await callService('catalog', '/internal/restaurants', { body: { merchantId: created.merchant.id, slug, name: created.merchant.name } })
    await callService('orders', '/internal/merchants', { body: { merchantId: created.merchant.id, outletId: created.outlet.id, storeName: created.merchant.name, address: input.address ?? '', phone: input.phone ?? '' } })
  } catch (err) {
    await db.query('DELETE FROM merchants WHERE id = $1', [created.merchant.id])
    await Promise.allSettled([
      callService('billing', `/internal/merchants/${created.merchant.id}`, { method: 'DELETE' }),
      callService('catalog', `/internal/merchants/${created.merchant.id}`, { method: 'DELETE' }),
      callService('orders', `/internal/merchants/${created.merchant.id}`, { method: 'DELETE' }),
    ])
    throw err
  }

  await audit(req, 'merchant.created', { merchantId: created.merchant.id, target: created.merchant.name, meta: { plan: input.planCode, slug } })
  await publish('merchant.created', { merchantId: created.merchant.id, name: created.merchant.name, slug }, [rooms.superAdmin()])
  return created
}

/** Device counts per plan limit bucket. */
export async function deviceUsage(merchantId: string) {
  const rows = await db.query<{ type: string; n: number }>('SELECT type, count(*)::int AS n FROM devices WHERE merchant_id = $1 AND is_active GROUP BY type', [merchantId])
  const by = Object.fromEntries(rows.map((r) => [r.type, r.n])) as Record<string, number>
  return {
    pos_terminals: (by.POS ?? 0) + (by.MOBILE_POS ?? 0),
    kiosks: by.KIOSK ?? 0,
    kds_screens: (by.KDS ?? 0) + (by.ODS ?? 0),
  }
}
