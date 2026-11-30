import type { FastifyInstance, FastifyRequest } from 'fastify'
import {
  ADMIN_ROLES, DEVICE_TYPES, POS_ROLES, STAFF_ROLES,
  assertFeature, assertLimit, badRequest, callService, conflict, createService, forbidden, merchantId, migrate, notFound,
  parse, publish, randomDigits, requireAuth, requireInternal, requireMerchant, requireSuperAdmin, rooms, rowsToCamel,
  signToken, toCamel, unauthorized, updateSet, z,
  type DeviceClaims, type DeviceType, type Role,
} from '@rp/common'
import { MIGRATIONS, audit, checkSecret, createMerchant, db, deviceUsage, hashSecret, pinLookup, publicUser, userClaims, type UserRow } from './lib'

const email = z.string().trim().toLowerCase().email('Enter a valid email')
const password = z.string().min(8, 'Use at least 8 characters')
const pin = z.string().regex(/^\d{4,6}$/, 'PIN must be 4 to 6 digits')
const deviceType = z.enum(['POS', 'MOBILE_POS', 'KIOSK', 'KDS', 'ODS', 'DISPLAY'])

async function merchantStatus(mid: string) {
  const m = await db.maybeOne<{ status: string }>('SELECT status FROM merchants WHERE id = $1', [mid])
  if (!m) throw unauthorized('This restaurant account no longer exists')
  if (m.status === 'suspended') throw forbidden('This restaurant account is suspended. Please contact support.')
}

async function authRoutes(app: FastifyInstance) {
  app.post('/auth/login', async (req) => {
    const body = parse(z.object({ email, password: z.string().min(1) }), req.body)
    const user = await db.maybeOne<UserRow>('SELECT * FROM users WHERE lower(email) = $1', [body.email])
    if (!user || !(await checkSecret(body.password, user.password_hash))) throw unauthorized('Email or password is incorrect')
    if (!user.is_active) throw forbidden('This account is disabled')
    if (user.merchant_id) await merchantStatus(user.merchant_id)
    await db.query('UPDATE users SET last_login_at = now() WHERE id = $1', [user.id])
    await audit(null, 'auth.login', { merchantId: user.merchant_id, actorId: user.id, actorName: user.name })
    return { token: signToken(userClaims(user), user.role === 'super_admin' ? '12h' : '7d'), user: publicUser(user) }
  })

  app.post('/auth/signup', async (req, reply) => {
    const body = parse(
      z.object({
        restaurantName: z.string().trim().min(2, 'Enter your restaurant name').max(80),
        ownerName: z.string().trim().min(2, 'Enter your name').max(80),
        email,
        password,
        phone: z.string().trim().max(30).optional(),
        planCode: z.string().default('premium'),
        cycle: z.enum(['monthly', 'yearly']).default('monthly'),
      }),
      req.body,
    )
    const { owner } = await createMerchant({ ...body, status: 'trial' }, req)
    reply.code(201)
    return { token: signToken(userClaims(owner), '7d'), user: publicUser(owner) }
  })

  /** Staff PIN sign-in on a paired device. */
  app.post('/auth/pin', async (req) => {
    const device = req.auth
    if (!device || device.typ !== 'device') throw unauthorized('This screen is not paired. Pair it from the admin portal first.')
    const body = parse(z.object({ pin }), req.body)
    await merchantStatus(device.mid)
    const dev = await db.maybeOne<{ is_active: boolean }>('SELECT is_active FROM devices WHERE id = $1', [device.sub])
    if (!dev?.is_active) throw unauthorized('This device was removed. Pair it again.')
    const user = await db.maybeOne<UserRow>('SELECT * FROM users WHERE merchant_id = $1 AND pin_lookup = $2', [device.mid, pinLookup(device.mid, body.pin)])
    if (!user || !(await checkSecret(body.pin, user.pin_hash))) throw unauthorized('Wrong PIN')
    if (!user.is_active) throw forbidden('This staff account is disabled')
    const allowed: Role[] = device.dtype === 'KDS' || device.dtype === 'ODS' ? ['kitchen', 'manager', 'owner'] : POS_ROLES
    if (!allowed.includes(user.role)) throw forbidden(`${user.role} accounts cannot use this screen`)
    if (user.outlet_id && user.outlet_id !== device.oid) throw forbidden('This staff member works at another outlet')
    await db.query('UPDATE users SET last_login_at = now() WHERE id = $1', [user.id])
    await audit(req, 'auth.pin_login', { merchantId: device.mid, actorId: user.id, actorName: user.name, meta: { device: device.name } })
    return { token: signToken(userClaims(user, { oid: device.oid, did: device.sub }), '14h'), user: publicUser(user) }
  })

  app.post('/auth/change-password', { preHandler: requireAuth }, async (req) => {
    const a = req.auth
    if (a?.typ !== 'user' || a.imp) throw forbidden()
    const body = parse(z.object({ currentPassword: z.string(), newPassword: password }), req.body)
    const user = await db.one<UserRow>('SELECT * FROM users WHERE id = $1', [a.sub])
    if (!(await checkSecret(body.currentPassword, user.password_hash))) throw badRequest('Current password is incorrect')
    await db.query('UPDATE users SET password_hash = $2, updated_at = now() WHERE id = $1', [a.sub, await hashSecret(body.newPassword)])
    await audit(req, 'auth.password_changed')
    return { ok: true }
  })

  app.get('/me', { preHandler: requireAuth }, async (req) => {
    const a = req.auth!
    const merchant = a.mid ? toCamel(await db.maybeOne('SELECT * FROM merchants WHERE id = $1', [a.mid])) : null
    const outlets = a.mid ? rowsToCamel(await db.query('SELECT * FROM outlets WHERE merchant_id = $1 ORDER BY created_at', [a.mid])) : []
    if (a.typ === 'device') {
      const device = await db.maybeOne('SELECT * FROM devices WHERE id = $1', [a.sub])
      if (!device?.is_active) throw unauthorized('This device was removed. Pair it again.')
      await db.query('UPDATE devices SET last_seen_at = now() WHERE id = $1', [a.sub])
      return { kind: 'device', device: toCamel(device), merchant, outlets }
    }
    const user = await db.maybeOne<UserRow>('SELECT * FROM users WHERE id = $1', [a.sub])
    if (!user?.is_active) throw unauthorized()
    return { kind: 'user', user: { ...publicUser(user), role: a.role }, impersonating: a.imp ?? null, merchant, outlets }
  })

  /** A screen enters the 6-digit code shown in the admin portal and becomes a paired device. */
  app.post('/devices/pair', async (req) => {
    const body = parse(z.object({ code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code'), userAgent: z.string().max(300).optional() }), req.body)
    const result = await db.tx(async (t) => {
      const code = await t.maybeOne('SELECT * FROM pairing_codes WHERE code = $1 FOR UPDATE', [body.code])
      if (!code || code.used_at || new Date(code.expires_at) < new Date()) throw badRequest('This code is wrong or has expired. Create a new one in the admin portal.')
      const device = await t.one(
        'INSERT INTO devices (merchant_id, outlet_id, type, name, user_agent, last_seen_at) VALUES ($1,$2,$3,$4,$5, now()) RETURNING *',
        [code.merchant_id, code.outlet_id, code.type, code.name, body.userAgent ?? null],
      )
      await t.query('UPDATE pairing_codes SET used_at = now(), device_id = $2 WHERE code = $1', [body.code, device.id])
      return device
    })
    await merchantStatus(result.merchant_id)
    const claims: DeviceClaims = { typ: 'device', sub: result.id, name: result.name, dtype: result.type, mid: result.merchant_id, oid: result.outlet_id }
    await audit(null, 'device.paired', { merchantId: result.merchant_id, actorName: result.name, target: result.type })
    await publish('device.changed', { merchantId: result.merchant_id }, [rooms.merchant(result.merchant_id)])
    return { token: signToken(claims, '3650d'), device: toCamel(result), path: DEVICE_TYPES.find((d) => d.type === result.type)?.path ?? '/pos' }
  })
}

/* ---- Staff (shared by the restaurant admin portal and super admin → restaurant → Users) ---- */

const staffBody = z.object({
  name: z.string().trim().min(2).max(60),
  email: email.optional().or(z.literal('').transform(() => undefined)),
  phone: z.string().max(30).optional(),
  password: password.optional().or(z.literal('').transform(() => undefined)),
  pin: pin.optional().or(z.literal('').transform(() => undefined)),
  role: z.enum(['owner', 'manager', 'cashier', 'waiter', 'kitchen']),
  outletId: z.string().uuid().nullish(),
  color: z.string().max(20).optional(),
  isActive: z.boolean().optional(),
})

async function checkPinFree(mid: string, value: string, exceptId?: string) {
  const clash = await db.maybeOne('SELECT id FROM users WHERE merchant_id = $1 AND pin_lookup = $2 AND id <> $3', [mid, pinLookup(mid, value), exceptId ?? '00000000-0000-0000-0000-000000000000'])
  if (clash) throw conflict('Another staff member already uses this PIN')
}

async function checkEmailFree(value: string, exceptId?: string) {
  const clash = await db.maybeOne('SELECT id FROM users WHERE lower(email) = lower($1) AND id <> $2', [value, exceptId ?? '00000000-0000-0000-0000-000000000000'])
  if (clash) throw conflict('Another account already uses this email')
}

async function checkOutlet(mid: string, outletId: string | null | undefined) {
  if (!outletId) return
  const o = await db.maybeOne('SELECT id FROM outlets WHERE id = $1 AND merchant_id = $2', [outletId, mid])
  if (!o) throw notFound('Outlet not found')
}

/** Super admins (and their support sessions) may manage owners and skip the plan's staff limit. */
const isPlatform = (req: FastifyRequest) => req.auth?.typ === 'user' && (req.auth.role === 'super_admin' || !!req.auth.imp)

async function createStaff(req: FastifyRequest, mid: string, input: unknown) {
  const body = parse(staffBody, input)
  const a = req.auth!
  if (body.role === 'owner' && a.typ === 'user' && a.role !== 'owner' && a.role !== 'super_admin') throw forbidden('Only an owner can add another owner')
  if (!body.pin && !body.password) throw badRequest('Give the staff member a POS PIN, a password (for the admin portal), or both')
  if (body.password && !body.email) throw badRequest('An email is needed to sign in with a password')
  if (!isPlatform(req)) {
    const used = (await db.one<{ n: number }>('SELECT count(*)::int AS n FROM users WHERE merchant_id = $1 AND is_active', [mid])).n
    await assertLimit(mid, 'staff', used, 'staff accounts')
  }
  await checkOutlet(mid, body.outletId)
  if (body.email) await checkEmailFree(body.email)
  if (body.pin) await checkPinFree(mid, body.pin)
  const row = await db.one<UserRow>(
    'INSERT INTO users (merchant_id, outlet_id, name, email, phone, password_hash, pin_hash, pin_lookup, role, color) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *',
    [mid, body.outletId ?? null, body.name, body.email ?? null, body.phone ?? null, body.password ? await hashSecret(body.password) : null, body.pin ? await hashSecret(body.pin) : null, body.pin ? pinLookup(mid, body.pin) : null, body.role, body.color ?? '#f97316'],
  )
  await audit(req, 'staff.created', { merchantId: mid, target: `${body.name} (${body.role})` })
  return publicUser(row)
}

async function updateStaff(req: FastifyRequest, mid: string, id: string, input: unknown) {
  const body = parse(staffBody.partial(), input)
  const current = await db.maybeOne<UserRow>('SELECT * FROM users WHERE id = $1 AND merchant_id = $2', [id, mid])
  if (!current) throw notFound('Staff member not found')
  const a = req.auth!
  if ((current.role === 'owner' || body.role === 'owner') && a.typ === 'user' && a.role !== 'owner' && a.role !== 'super_admin') throw forbidden('Only an owner can change an owner')
  if (current.role === 'owner' && (body.isActive === false || (body.role && body.role !== 'owner'))) {
    const owners = (await db.one<{ n: number }>("SELECT count(*)::int AS n FROM users WHERE merchant_id = $1 AND role = 'owner' AND is_active", [mid])).n
    if (owners <= 1) throw badRequest('A restaurant needs at least one active owner')
  }
  if (body.password && !(body.email ?? current.email)) throw badRequest('An email is needed to sign in with a password')
  await checkOutlet(mid, body.outletId)
  if (body.email && body.email !== current.email?.toLowerCase()) await checkEmailFree(body.email, id)
  if (body.pin) await checkPinFree(mid, body.pin, id)
  const { password: pw, pin: p, ...rest } = body
  const data: Record<string, unknown> = { ...rest }
  if (pw) data.passwordHash = await hashSecret(pw)
  if (p) Object.assign(data, { pinHash: await hashSecret(p), pinLookup: pinLookup(mid, p) })
  const set = updateSet(data, 3)
  if (!set.count) return publicUser(current)
  const row = await db.one<UserRow>(`UPDATE users SET ${set.sql}, updated_at = now() WHERE id = $1 AND merchant_id = $2 RETURNING *`, [id, mid, ...set.values])
  await audit(req, 'staff.updated', { merchantId: mid, target: row.name, meta: { ...rest, passwordChanged: !!pw, pinChanged: !!p } })
  return publicUser(row)
}

async function deleteStaff(req: FastifyRequest, mid: string, id: string) {
  const current = await db.maybeOne<UserRow>('SELECT * FROM users WHERE id = $1 AND merchant_id = $2', [id, mid])
  if (!current) throw notFound('Staff member not found')
  if (current.role === 'owner') throw badRequest('Owners cannot be deleted. Change their role first.')
  await db.query('DELETE FROM users WHERE id = $1', [id])
  await audit(req, 'staff.deleted', { merchantId: mid, target: current.name })
  return { ok: true }
}

async function merchantRoutes(app: FastifyInstance) {
  const admin = { preHandler: requireMerchant({ roles: ADMIN_ROLES }) }
  const owner = { preHandler: requireMerchant({ roles: ['owner'] }) }

  app.get('/merchant', admin, async (req) => toCamel(await db.one('SELECT * FROM merchants WHERE id = $1', [merchantId(req)])))

  app.put('/merchant', owner, async (req) => {
    const body = parse(z.object({ name: z.string().trim().min(2).max(80), legalName: z.string().max(120).nullish(), registrationNo: z.string().max(40).nullish(), email: z.string().email().nullish().or(z.literal('')), phone: z.string().max(30).nullish(), address: z.string().max(300).nullish(), timezone: z.string().max(60).optional() }).partial(), req.body)
    const set = updateSet(body, 2)
    if (!set.count) throw badRequest('Nothing to update')
    const row = await db.one(`UPDATE merchants SET ${set.sql}, updated_at = now() WHERE id = $1 RETURNING *`, [merchantId(req), ...set.values])
    await audit(req, 'merchant.updated', { meta: body })
    await publish('merchant.changed', { merchantId: row.id, name: row.name }, [rooms.merchant(row.id), rooms.superAdmin()])
    if (body.name) await callService('catalog', `/internal/restaurants/${row.id}`, { method: 'PATCH', body: { name: body.name } }).catch(() => {})
    return toCamel(row)
  })

  /* Outlets */
  app.get('/outlets', { preHandler: requireMerchant({ roles: STAFF_ROLES, devices: [] }) }, async (req) => rowsToCamel(await db.query('SELECT * FROM outlets WHERE merchant_id = $1 ORDER BY created_at', [merchantId(req)])))

  app.post('/outlets', owner, async (req, reply) => {
    const mid = merchantId(req)
    const body = parse(z.object({ name: z.string().trim().min(2).max(80), address: z.string().max(300).optional(), phone: z.string().max(30).optional() }), req.body)
    const count = (await db.one<{ n: number }>('SELECT count(*)::int AS n FROM outlets WHERE merchant_id = $1 AND is_active', [mid])).n
    if (count >= 1) await assertFeature(req, 'multi_outlet', 'More than one outlet needs the Premium plan.')
    await assertLimit(req, 'outlets', count, 'outlets')
    const row = await db.one('INSERT INTO outlets (merchant_id, name, address, phone) VALUES ($1,$2,$3,$4) RETURNING *', [mid, body.name, body.address ?? null, body.phone ?? null])
    await audit(req, 'outlet.created', { target: body.name })
    reply.code(201)
    return toCamel(row)
  })

  app.put('/outlets/:id', owner, async (req) => {
    const body = parse(z.object({ name: z.string().trim().min(2).max(80), address: z.string().max(300).nullish(), phone: z.string().max(30).nullish(), isActive: z.boolean() }).partial(), req.body)
    const set = updateSet(body, 3)
    if (!set.count) throw badRequest('Nothing to update')
    const row = await db.maybeOne(`UPDATE outlets SET ${set.sql} WHERE id = $1 AND merchant_id = $2 RETURNING *`, [(req.params as { id: string }).id, merchantId(req), ...set.values])
    if (!row) throw notFound('Outlet not found')
    return toCamel(row)
  })

  /* Staff */
  app.get('/staff', admin, async (req) => (await db.query<UserRow>('SELECT * FROM users WHERE merchant_id = $1 ORDER BY role, name', [merchantId(req)])).map(publicUser))

  app.post('/staff', admin, async (req, reply) => {
    const row = await createStaff(req, merchantId(req), req.body)
    reply.code(201)
    return row
  })

  app.put('/staff/:id', admin, async (req) => updateStaff(req, merchantId(req), (req.params as { id: string }).id, req.body))

  app.delete('/staff/:id', admin, async (req) => deleteStaff(req, merchantId(req), (req.params as { id: string }).id))

  /* Devices */
  app.get('/devices', admin, async (req) => {
    const mid = merchantId(req)
    const [devices, codes] = await Promise.all([
      db.query('SELECT d.*, o.name AS outlet_name FROM devices d JOIN outlets o ON o.id = d.outlet_id WHERE d.merchant_id = $1 ORDER BY d.paired_at DESC', [mid]),
      db.query('SELECT * FROM pairing_codes WHERE merchant_id = $1 AND used_at IS NULL AND expires_at > now() ORDER BY expires_at DESC', [mid]),
    ])
    return { devices: rowsToCamel(devices), pendingCodes: rowsToCamel(codes), usage: await deviceUsage(mid) }
  })

  app.post('/pairing-codes', admin, async (req, reply) => {
    const mid = merchantId(req)
    const body = parse(z.object({ type: deviceType, name: z.string().trim().min(1).max(40), outletId: z.string().uuid() }), req.body)
    const outlet = await db.maybeOne('SELECT id FROM outlets WHERE id = $1 AND merchant_id = $2', [body.outletId, mid])
    if (!outlet) throw notFound('Outlet not found')
    const def = DEVICE_TYPES.find((d) => d.type === body.type)!
    await assertFeature(req, def.feature, `${def.label} is not included in your plan.`)
    if (def.limit) {
      const usage = await deviceUsage(mid)
      const pending = (await db.one<{ n: number }>("SELECT count(*)::int AS n FROM pairing_codes WHERE merchant_id = $1 AND used_at IS NULL AND expires_at > now() AND type = ANY($2)", [mid, DEVICE_TYPES.filter((d) => d.limit === def.limit).map((d) => d.type)])).n
      await assertLimit(req, def.limit, usage[def.limit as keyof typeof usage] + pending, def.label.toLowerCase() + 's')
    }
    let code = randomDigits(6)
    for (let i = 0; i < 5 && (await db.maybeOne('SELECT 1 FROM pairing_codes WHERE code = $1', [code])); i++) code = randomDigits(6)
    const row = await db.one("INSERT INTO pairing_codes (code, merchant_id, outlet_id, type, name, created_by, expires_at) VALUES ($1,$2,$3,$4,$5,$6, now() + interval '15 minutes') RETURNING *", [code, mid, body.outletId, body.type, body.name, req.auth?.typ === 'user' ? req.auth.name : null])
    await audit(req, 'device.code_created', { target: `${body.type} ${body.name}` })
    reply.code(201)
    return toCamel(row)
  })

  app.put('/devices/:id', admin, async (req) => {
    const body = parse(z.object({ name: z.string().trim().min(1).max(40), isActive: z.boolean(), settings: z.record(z.string(), z.unknown()) }).partial(), req.body)
    const mid = merchantId(req)
    if (body.isActive) {
      const dev = await db.maybeOne<{ type: DeviceType; is_active: boolean }>('SELECT type, is_active FROM devices WHERE id = $1 AND merchant_id = $2', [(req.params as { id: string }).id, mid])
      const def = dev && DEVICE_TYPES.find((d) => d.type === dev.type)
      if (dev && !dev.is_active && def?.limit) {
        const usage = await deviceUsage(mid)
        await assertLimit(req, def.limit, usage[def.limit as keyof typeof usage], def.label.toLowerCase() + 's')
      }
    }
    const set = updateSet(body, 3)
    if (!set.count) throw badRequest('Nothing to update')
    const row = await db.maybeOne(`UPDATE devices SET ${set.sql} WHERE id = $1 AND merchant_id = $2 RETURNING *`, [(req.params as { id: string }).id, mid, ...set.values])
    if (!row) throw notFound('Device not found')
    await audit(req, 'device.updated', { target: row.name, meta: body })
    await publish('device.changed', { merchantId: mid, deviceId: row.id, isActive: row.is_active }, [rooms.merchant(mid)])
    return toCamel(row)
  })

  app.delete('/devices/:id', admin, async (req) => {
    const mid = merchantId(req)
    const row = await db.maybeOne('DELETE FROM devices WHERE id = $1 AND merchant_id = $2 RETURNING *', [(req.params as { id: string }).id, mid])
    if (!row) throw notFound('Device not found')
    await audit(req, 'device.removed', { target: row.name })
    await publish('device.changed', { merchantId: mid, deviceId: row.id, isActive: false }, [rooms.merchant(mid)])
    return { ok: true }
  })

  app.delete('/pairing-codes/:code', admin, async (req) => {
    await db.query('DELETE FROM pairing_codes WHERE code = $1 AND merchant_id = $2 AND used_at IS NULL', [(req.params as { code: string }).code, merchantId(req)])
    return { ok: true }
  })

  app.get('/audit', admin, async (req) => {
    const q = req.query as { limit?: string; before?: string }
    const limit = Math.min(Number(q.limit) || 100, 500)
    return rowsToCamel(await db.query('SELECT * FROM audit_logs WHERE merchant_id = $1 AND ($2::bigint IS NULL OR id < $2) ORDER BY id DESC LIMIT $3', [merchantId(req), q.before ?? null, limit]))
  })

  /** Staff list visible on POS for "who served" pickers (names only). */
  app.get('/staff/directory', { preHandler: requireMerchant({ roles: STAFF_ROLES, devices: ['POS', 'MOBILE_POS', 'KDS'] }) }, async (req) =>
    rowsToCamel(await db.query("SELECT id, name, role, color FROM users WHERE merchant_id = $1 AND is_active AND role <> 'super_admin' ORDER BY name", [merchantId(req)])),
  )
}

async function superRoutes(app: FastifyInstance) {
  const sa = { preHandler: requireSuperAdmin }

  app.get('/super/stats', sa, async () => {
    const r = await db.one(`SELECT
      (SELECT count(*)::int FROM merchants) AS merchants,
      (SELECT count(*)::int FROM merchants WHERE status = 'suspended') AS suspended,
      (SELECT count(*)::int FROM merchants WHERE created_at > now() - interval '30 days') AS new_30d,
      (SELECT count(*)::int FROM outlets) AS outlets,
      (SELECT count(*)::int FROM users WHERE role <> 'super_admin') AS users,
      (SELECT count(*)::int FROM devices WHERE is_active) AS devices,
      (SELECT count(*)::int FROM devices WHERE is_active AND last_seen_at > now() - interval '10 minutes') AS devices_online`)
    return toCamel(r)
  })

  app.get('/super/merchants', sa, async (req) => {
    const q = (req.query as { q?: string }).q?.trim()
    const rows = await db.query(
      `SELECT m.*,
        (SELECT count(*)::int FROM outlets o WHERE o.merchant_id = m.id) AS outlet_count,
        (SELECT count(*)::int FROM users u WHERE u.merchant_id = m.id) AS user_count,
        (SELECT count(*)::int FROM devices d WHERE d.merchant_id = m.id AND d.is_active) AS device_count,
        (SELECT u.name FROM users u WHERE u.merchant_id = m.id AND u.role = 'owner' ORDER BY u.created_at LIMIT 1) AS owner_name
       FROM merchants m
       WHERE $1::text IS NULL OR m.name ILIKE '%' || $1 || '%' OR m.email ILIKE '%' || $1 || '%' OR m.slug ILIKE '%' || $1 || '%'
       ORDER BY m.created_at DESC`,
      [q || null],
    )
    return rowsToCamel(rows)
  })

  app.post('/super/merchants', sa, async (req, reply) => {
    const body = parse(
      z.object({
        restaurantName: z.string().trim().min(2).max(80),
        ownerName: z.string().trim().min(2).max(80),
        email,
        password,
        phone: z.string().max(30).optional(),
        address: z.string().max(300).optional(),
        planCode: z.string().default('lite'),
        cycle: z.enum(['monthly', 'yearly']).default('monthly'),
        status: z.enum(['trial', 'active']).default('trial'),
      }),
      req.body,
    )
    const created = await createMerchant(body, req)
    reply.code(201)
    return { merchant: toCamel(created.merchant), owner: publicUser(created.owner) }
  })

  app.get('/super/merchants/:id', sa, async (req) => {
    const id = (req.params as { id: string }).id
    const merchant = await db.maybeOne('SELECT * FROM merchants WHERE id = $1', [id])
    if (!merchant) throw notFound('Merchant not found')
    const [outlets, users, devices, auditRows] = await Promise.all([
      db.query('SELECT * FROM outlets WHERE merchant_id = $1 ORDER BY created_at', [id]),
      db.query<UserRow>('SELECT * FROM users WHERE merchant_id = $1 ORDER BY role, name', [id]),
      db.query('SELECT d.*, o.name AS outlet_name FROM devices d JOIN outlets o ON o.id = d.outlet_id WHERE d.merchant_id = $1 ORDER BY paired_at DESC', [id]),
      db.query('SELECT * FROM audit_logs WHERE merchant_id = $1 ORDER BY id DESC LIMIT 50', [id]),
    ])
    return { merchant: toCamel(merchant), outlets: rowsToCamel(outlets), users: users.map(publicUser), devices: rowsToCamel(devices), audit: rowsToCamel(auditRows) }
  })

  app.patch('/super/merchants/:id', sa, async (req) => {
    const id = (req.params as { id: string }).id
    const body = parse(z.object({ name: z.string().trim().min(2).max(80), status: z.enum(['active', 'suspended']), notes: z.string().max(2000).nullish(), email: z.string().email().nullish(), phone: z.string().max(30).nullish(), address: z.string().max(300).nullish() }).partial(), req.body)
    const set = updateSet(body, 2)
    if (!set.count) throw badRequest('Nothing to update')
    const row = await db.maybeOne(`UPDATE merchants SET ${set.sql}, updated_at = now() WHERE id = $1 RETURNING *`, [id, ...set.values])
    if (!row) throw notFound('Merchant not found')
    if (body.status) await callService('billing', `/internal/subscriptions/${id}/suspend`, { body: { suspended: body.status === 'suspended' } })
    if (body.name) await callService('catalog', `/internal/restaurants/${id}`, { method: 'PATCH', body: { name: body.name } }).catch(() => {})
    await audit(req, body.status === 'suspended' ? 'merchant.suspended' : body.status === 'active' ? 'merchant.reactivated' : 'merchant.updated', { merchantId: id, target: row.name, meta: body })
    await publish('merchant.changed', { merchantId: id, status: row.status }, [rooms.merchant(id), rooms.superAdmin()])
    return toCamel(row)
  })

  /** "Log in as": a 12-hour owner token for the merchant, marked with the super admin's id. */
  app.post('/super/merchants/:id/impersonate', sa, async (req) => {
    const id = (req.params as { id: string }).id
    const a = req.auth!
    if (a.typ !== 'user') throw forbidden()
    const merchant = await db.maybeOne('SELECT id, name FROM merchants WHERE id = $1', [id])
    if (!merchant) throw notFound('Merchant not found')
    const ownerUser = await db.maybeOne<UserRow>("SELECT * FROM users WHERE merchant_id = $1 AND role = 'owner' AND is_active ORDER BY created_at LIMIT 1", [id])
    await audit(req, 'super.impersonate', { merchantId: id, target: merchant.name })
    const token = signToken({ typ: 'user', sub: ownerUser?.id ?? a.sub, name: `${a.name} (support)`, role: 'owner', mid: id, oid: null, imp: a.sub }, '12h')
    return { token, merchant: toCamel(merchant) }
  })

  /* Users of one restaurant, managed from super admin → Restaurants → (restaurant) → Users */
  const merchantOf = async (req: FastifyRequest) => {
    const id = (req.params as { id: string }).id
    const m = await db.maybeOne<{ id: string }>('SELECT id FROM merchants WHERE id = $1', [id])
    if (!m) throw notFound('Merchant not found')
    return m.id
  }
  app.get('/super/merchants/:id/users', sa, async (req) => (await db.query<UserRow>('SELECT * FROM users WHERE merchant_id = $1 ORDER BY role, name', [await merchantOf(req)])).map(publicUser))
  app.post('/super/merchants/:id/users', sa, async (req, reply) => {
    const row = await createStaff(req, await merchantOf(req), req.body)
    reply.code(201)
    return row
  })
  app.put('/super/merchants/:id/users/:uid', sa, async (req) => updateStaff(req, await merchantOf(req), (req.params as { uid: string }).uid, req.body))
  app.delete('/super/merchants/:id/users/:uid', sa, async (req) => deleteStaff(req, await merchantOf(req), (req.params as { uid: string }).uid))

  app.get('/super/users', sa, async (req) => {
    const q = (req.query as { q?: string; role?: string })
    const rows = await db.query<UserRow & { merchant_name: string }>(
      `SELECT u.*, m.name AS merchant_name FROM users u LEFT JOIN merchants m ON m.id = u.merchant_id
       WHERE ($1::text IS NULL OR u.name ILIKE '%' || $1 || '%' OR u.email ILIKE '%' || $1 || '%')
         AND ($2::text IS NULL OR u.role = $2)
       ORDER BY u.created_at DESC LIMIT 500`,
      [q.q?.trim() || null, q.role || null],
    )
    return rows.map((r) => ({ ...publicUser(r), merchantName: r.merchant_name }))
  })

  app.post('/super/admins', sa, async (req, reply) => {
    const body = parse(z.object({ name: z.string().trim().min(2).max(60), email, password }), req.body)
    const row = await db.one<UserRow>("INSERT INTO users (name, email, password_hash, role) VALUES ($1,$2,$3,'super_admin') RETURNING *", [body.name, body.email, await hashSecret(body.password)])
    await audit(req, 'super.admin_created', { target: body.email })
    reply.code(201)
    return publicUser(row)
  })

  app.patch('/super/users/:id', sa, async (req) => {
    const id = (req.params as { id: string }).id
    const body = parse(z.object({ isActive: z.boolean().optional(), password: password.optional(), name: z.string().trim().min(2).max(60).optional() }), req.body)
    if (id === req.auth?.sub && body.isActive === false) throw badRequest('You cannot disable your own account')
    const data: Record<string, unknown> = { isActive: body.isActive, name: body.name }
    if (body.password) data.passwordHash = await hashSecret(body.password)
    const set = updateSet(data, 2)
    if (!set.count) throw badRequest('Nothing to update')
    const row = await db.maybeOne<UserRow>(`UPDATE users SET ${set.sql}, updated_at = now() WHERE id = $1 RETURNING *`, [id, ...set.values])
    if (!row) throw notFound('User not found')
    await audit(req, 'super.user_updated', { merchantId: row.merchant_id, target: row.email ?? row.name, meta: { isActive: body.isActive, passwordReset: !!body.password } })
    return publicUser(row)
  })

  app.get('/super/devices', sa, async () =>
    rowsToCamel(await db.query('SELECT d.*, m.name AS merchant_name, o.name AS outlet_name FROM devices d JOIN merchants m ON m.id = d.merchant_id JOIN outlets o ON o.id = d.outlet_id ORDER BY d.last_seen_at DESC NULLS LAST LIMIT 1000')),
  )

  app.get('/super/audit', sa, async (req) => {
    const q = req.query as { merchantId?: string; limit?: string }
    return rowsToCamel(await db.query('SELECT a.*, m.name AS merchant_name FROM audit_logs a LEFT JOIN merchants m ON m.id = a.merchant_id WHERE ($1::uuid IS NULL OR a.merchant_id = $1) ORDER BY a.id DESC LIMIT $2', [q.merchantId || null, Math.min(Number(q.limit) || 200, 1000)]))
  })
}

async function internalRoutes(app: FastifyInstance) {
  const internal = { preHandler: requireInternal }
  app.get('/internal/merchants/:id', internal, async (req) => {
    const id = (req.params as { id: string }).id
    const merchant = await db.maybeOne('SELECT * FROM merchants WHERE id = $1', [id])
    if (!merchant) throw notFound('Merchant not found')
    return { ...toCamel(merchant), outlets: rowsToCamel(await db.query('SELECT * FROM outlets WHERE merchant_id = $1', [id])) }
  })
  app.get('/internal/merchants', internal, async () => rowsToCamel(await db.query('SELECT id, name, slug, email, status, timezone FROM merchants')))
  app.get('/internal/devices/:id', internal, async (req) => {
    const row = await db.maybeOne('SELECT id, merchant_id, outlet_id, type, name, is_active FROM devices WHERE id = $1', [(req.params as { id: string }).id])
    return row ? toCamel(row) : { isActive: false }
  })
  app.get('/internal/owners/:merchantId', internal, async (req) =>
    rowsToCamel(await db.query("SELECT id, name, email FROM users WHERE merchant_id = $1 AND role IN ('owner','manager') AND is_active AND email IS NOT NULL", [(req.params as { merchantId: string }).merchantId])),
  )
  app.post('/internal/audit', internal, async (req) => {
    const body = parse(z.object({ merchantId: z.string().nullish(), actorName: z.string().optional(), action: z.string(), target: z.string().optional(), meta: z.unknown().optional() }), req.body)
    await audit(null, body.action, { merchantId: body.merchantId ?? null, actorName: body.actorName, target: body.target, meta: body.meta })
    return { ok: true }
  })
}

await migrate(db, MIGRATIONS)
await createService('identity', async (app) => {
  await authRoutes(app)
  await merchantRoutes(app)
  await superRoutes(app)
  await internalRoutes(app)
})
