import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { FastifyInstance } from 'fastify'
import {
  DEFAULT_ADDONS, DEFAULT_PLANS, FEATURES, FEATURE_KEYS, UNLIMITED,
  ADMIN_ROLES, STAFF_ROLES,
  badRequest, callService, createDb, createService, merchantId, migrate, notFound, parse, publish, requireInternal, requireMerchant,
  requireSuperAdmin, round2, rooms, rowsToCamel, toCamel, z,
  type Entitlements, type FeatureKey, type Limits, type SubscriptionStatus,
} from '@rp/common'

const db = createDb('billing')
const MIGRATIONS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../migrations')

type PlanRow = { code: string; name: string; tagline: string; monthly_price: number; yearly_price: number; currency: string; features: string[]; limits: Limits; highlight: boolean; is_public: boolean; sort_order: number }
type AddonRow = { code: string; name: string; description: string; monthly_price: number; currency: string; features: string[]; limits_delta: Partial<Limits>; per_unit: boolean; is_public: boolean; sort_order: number }
type SubRow = {
  merchant_id: string; plan_code: string; cycle: 'monthly' | 'yearly'; status: SubscriptionStatus; trial_ends_at: Date | null; current_period_end: Date | null
  grace_days: number; features_add: string[]; features_remove: string[]; limits_override: Partial<Limits>; custom_price: number | null; notes: string | null; created_at: Date; updated_at: Date
}

const DAY = 86_400_000

async function seedCatalog() {
  for (const p of DEFAULT_PLANS) {
    await db.query(
      'INSERT INTO plans (code, name, tagline, monthly_price, yearly_price, currency, features, limits, highlight, sort_order) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (code) DO NOTHING',
      [p.code, p.name, p.tagline, p.monthlyPrice, p.yearlyPrice, p.currency, p.features, JSON.stringify(p.limits), p.highlight, p.sortOrder],
    )
  }
  for (const a of DEFAULT_ADDONS) {
    await db.query(
      'INSERT INTO addons (code, name, description, monthly_price, currency, features, limits_delta, per_unit, sort_order) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (code) DO NOTHING',
      [a.code, a.name, a.description, a.monthlyPrice, a.currency, a.features, JSON.stringify(a.limitsDelta), a.perUnit, a.sortOrder],
    )
  }
}

/** Status as of now: an expired trial or an unpaid period past its grace days stops the account. */
function effective(sub: SubRow) {
  const now = Date.now()
  if (sub.status === 'suspended' || sub.status === 'cancelled') return { status: sub.status, active: false }
  if (sub.status === 'trial') {
    const ends = sub.trial_ends_at?.getTime() ?? 0
    return ends > now ? { status: 'trial' as const, active: true } : { status: 'past_due' as const, active: false }
  }
  const end = sub.current_period_end?.getTime()
  if (!end || end > now) return { status: 'active' as const, active: true }
  return { status: 'past_due' as const, active: end + sub.grace_days * DAY > now }
}

function addLimits(base: Limits, delta: Partial<Limits>, times = 1): Limits {
  const out = { ...base }
  for (const [k, v] of Object.entries(delta) as [keyof Limits, number][]) {
    if (out[k] === UNLIMITED) continue
    out[k] = (out[k] ?? 0) + v * times
  }
  return out
}

async function entitlementsFor(mid: string): Promise<Entitlements> {
  const sub = await db.maybeOne<SubRow>('SELECT * FROM subscriptions WHERE merchant_id = $1', [mid])
  if (!sub) throw notFound('No subscription for this restaurant')
  const plan = await db.one<PlanRow>('SELECT * FROM plans WHERE code = $1', [sub.plan_code])
  const addons = await db.query<{ addon_code: string; quantity: number; features: string[]; limits_delta: Partial<Limits> }>(
    'SELECT sa.addon_code, sa.quantity, a.features, a.limits_delta FROM subscription_addons sa JOIN addons a ON a.code = sa.addon_code WHERE sa.merchant_id = $1',
    [mid],
  )
  const features = new Set<string>([...plan.features, ...addons.flatMap((a) => a.features), ...sub.features_add])
  for (const f of sub.features_remove) features.delete(f)
  let limits: Limits = { ...{ pos_terminals: 1, kiosks: 0, kds_screens: 0, outlets: 1, staff: 5 }, ...(plan.limits as Partial<Limits>) }
  for (const a of addons) limits = addLimits(limits, a.limits_delta, a.quantity)
  limits = { ...limits, ...sub.limits_override }
  const eff = effective(sub)
  return {
    merchantId: mid,
    planCode: plan.code,
    planName: plan.name,
    status: eff.status,
    active: eff.active,
    trialEndsAt: sub.trial_ends_at?.toISOString() ?? null,
    currentPeriodEnd: sub.current_period_end?.toISOString() ?? null,
    features: [...features].filter((f): f is FeatureKey => (FEATURE_KEYS as string[]).includes(f)),
    limits,
    addons: addons.map((a) => ({ code: a.addon_code, quantity: a.quantity })),
  }
}

/** Monthly price of a subscription including add-ons (yearly plans are divided by 12). */
async function monthlyValue(sub: SubRow) {
  const plan = await db.one<PlanRow>('SELECT * FROM plans WHERE code = $1', [sub.plan_code])
  const base = sub.custom_price ?? (sub.cycle === 'yearly' ? plan.yearly_price / 12 : plan.monthly_price)
  const addons = await db.query<{ total: number }>('SELECT COALESCE(sum(a.monthly_price * sa.quantity), 0) AS total FROM subscription_addons sa JOIN addons a ON a.code = sa.addon_code WHERE sa.merchant_id = $1', [sub.merchant_id])
  return round2(Number(base) + Number(addons[0]?.total ?? 0))
}

async function changed(mid: string, reason: string) {
  await publish('subscription.changed', { merchantId: mid, reason }, [rooms.merchant(mid), rooms.superAdmin()])
}

const addonList = z.array(z.object({ code: z.string(), quantity: z.number().int().min(1).max(99).default(1) })).max(20)

async function setAddons(mid: string, addons: { code: string; quantity: number }[]) {
  await db.tx(async (t) => {
    await t.query('DELETE FROM subscription_addons WHERE merchant_id = $1', [mid])
    for (const a of addons) {
      const def = await t.maybeOne<AddonRow>('SELECT * FROM addons WHERE code = $1', [a.code])
      if (!def) throw badRequest(`Unknown add-on ${a.code}`)
      await t.query('INSERT INTO subscription_addons (merchant_id, addon_code, quantity) VALUES ($1,$2,$3)', [mid, a.code, def.per_unit ? a.quantity : 1])
    }
  })
}

const planOut = (p: PlanRow) => toCamel(p)

async function publicRoutes(app: FastifyInstance) {
  app.get('/plans', async () => {
    const [plans, addons] = await Promise.all([
      db.query<PlanRow>('SELECT * FROM plans WHERE is_public ORDER BY sort_order, monthly_price'),
      db.query<AddonRow>('SELECT * FROM addons WHERE is_public ORDER BY sort_order'),
    ])
    return { plans: plans.map(planOut), addons: rowsToCamel(addons), features: FEATURES, trialDays: 30 }
  })

  app.post('/leads', async (req, reply) => {
    const body = parse(z.object({ name: z.string().trim().min(2).max(80), phone: z.string().trim().min(6).max(30), email: z.string().trim().email().optional().or(z.literal('')), restaurantName: z.string().trim().max(120).optional(), area: z.string().trim().max(120).optional(), planCode: z.string().max(40).optional(), message: z.string().max(1000).optional() }), req.body)
    const row = await db.one('INSERT INTO leads (name, phone, email, restaurant_name, area, plan_code, message) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *', [body.name, body.phone, body.email || null, body.restaurantName ?? null, body.area ?? null, body.planCode ?? null, body.message ?? null])
    await publish('lead.created', { id: row.id, name: body.name }, [rooms.superAdmin()])
    reply.code(201)
    return { ok: true }
  })
}

async function merchantRoutes(app: FastifyInstance) {
  app.get('/entitlements', { preHandler: requireMerchant({ roles: STAFF_ROLES, devices: [] }) }, async (req) => entitlementsFor(merchantId(req)))

  app.get('/my', { preHandler: requireMerchant({ roles: ADMIN_ROLES }) }, async (req) => {
    const mid = merchantId(req)
    const sub = await db.maybeOne<SubRow>('SELECT * FROM subscriptions WHERE merchant_id = $1', [mid])
    if (!sub) throw notFound('No subscription')
    const [plan, addons, payments, requests, entitlements] = await Promise.all([
      db.one<PlanRow>('SELECT * FROM plans WHERE code = $1', [sub.plan_code]),
      db.query('SELECT sa.*, a.name, a.monthly_price, a.per_unit FROM subscription_addons sa JOIN addons a ON a.code = sa.addon_code WHERE sa.merchant_id = $1', [mid]),
      db.query('SELECT * FROM payments WHERE merchant_id = $1 ORDER BY paid_at DESC LIMIT 50', [mid]),
      db.query('SELECT * FROM change_requests WHERE merchant_id = $1 ORDER BY created_at DESC LIMIT 20', [mid]),
      entitlementsFor(mid),
    ])
    return { subscription: { ...toCamel(sub), ...effective(sub), monthlyValue: await monthlyValue(sub) }, plan: planOut(plan), addons: rowsToCamel(addons), payments: rowsToCamel(payments), requests: rowsToCamel(requests), entitlements }
  })

  /**
   * During the free trial an owner can switch plans and add-ons instantly. After that, changes become a request
   * the platform team confirms once the new amount is paid (no payment gateway yet).
   */
  app.post('/my/change', { preHandler: requireMerchant({ roles: ['owner'] }) }, async (req) => {
    const mid = merchantId(req)
    const body = parse(z.object({ planCode: z.string().optional(), cycle: z.enum(['monthly', 'yearly']).optional(), addons: addonList.optional(), message: z.string().max(500).optional() }), req.body)
    const sub = await db.one<SubRow>('SELECT * FROM subscriptions WHERE merchant_id = $1', [mid])
    if (body.planCode && !(await db.maybeOne('SELECT 1 FROM plans WHERE code = $1', [body.planCode]))) throw badRequest('Unknown plan')
    const eff = effective(sub)
    if (sub.status === 'trial' && eff.active) {
      await db.query('UPDATE subscriptions SET plan_code = COALESCE($2, plan_code), cycle = COALESCE($3, cycle), updated_at = now() WHERE merchant_id = $1', [mid, body.planCode ?? null, body.cycle ?? null])
      if (body.addons) await setAddons(mid, body.addons)
      await changed(mid, 'trial_change')
      await callService('identity', '/internal/audit', { body: { merchantId: mid, actorName: req.auth?.typ === 'user' ? req.auth.name : 'owner', action: 'billing.trial_plan_changed', target: body.planCode, meta: body } }).catch(() => {})
      return { applied: true, entitlements: await entitlementsFor(mid) }
    }
    await db.query('INSERT INTO change_requests (merchant_id, plan_code, cycle, addons, message, requested_by) VALUES ($1,$2,$3,$4,$5,$6)', [mid, body.planCode ?? null, body.cycle ?? null, JSON.stringify(body.addons ?? []), body.message ?? null, req.auth?.typ === 'user' ? req.auth.name : null])
    await publish('billing.request', { merchantId: mid }, [rooms.superAdmin()])
    return { applied: false, message: 'Request sent. Our team will confirm the change and the new amount shortly.' }
  })
}

async function superRoutes(app: FastifyInstance) {
  const sa = { preHandler: requireSuperAdmin }
  const limitsSchema = z.object({ pos_terminals: z.number().int().min(-1), kiosks: z.number().int().min(-1), kds_screens: z.number().int().min(-1), outlets: z.number().int().min(-1), staff: z.number().int().min(-1) })
  const featureList = z.array(z.enum(FEATURE_KEYS as [FeatureKey, ...FeatureKey[]]))
  const planSchema = z.object({ name: z.string().trim().min(2).max(40), tagline: z.string().max(160), monthlyPrice: z.number().min(0), yearlyPrice: z.number().min(0), currency: z.string().length(3), features: featureList, limits: limitsSchema, highlight: z.boolean(), isPublic: z.boolean(), sortOrder: z.number().int() })

  app.get('/super/catalog', sa, async () => ({
    plans: (await db.query<PlanRow>('SELECT * FROM plans ORDER BY sort_order')).map(planOut),
    addons: rowsToCamel(await db.query('SELECT * FROM addons ORDER BY sort_order')),
    features: FEATURES,
  }))

  app.post('/super/plans', sa, async (req, reply) => {
    const body = parse(planSchema.extend({ code: z.string().trim().regex(/^[a-z0-9_-]{2,30}$/, 'Use lowercase letters, numbers, - or _') }), req.body)
    const row = await db.one<PlanRow>('INSERT INTO plans (code, name, tagline, monthly_price, yearly_price, currency, features, limits, highlight, is_public, sort_order) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *', [body.code, body.name, body.tagline, body.monthlyPrice, body.yearlyPrice, body.currency, body.features, JSON.stringify(body.limits), body.highlight, body.isPublic, body.sortOrder])
    await publish('plans.changed', {}, [rooms.superAdmin()])
    reply.code(201)
    return planOut(row)
  })

  app.put('/super/plans/:code', sa, async (req) => {
    const body = parse(planSchema, req.body)
    const row = await db.maybeOne<PlanRow>('UPDATE plans SET name=$2, tagline=$3, monthly_price=$4, yearly_price=$5, currency=$6, features=$7, limits=$8, highlight=$9, is_public=$10, sort_order=$11, updated_at=now() WHERE code=$1 RETURNING *', [(req.params as { code: string }).code, body.name, body.tagline, body.monthlyPrice, body.yearlyPrice, body.currency, body.features, JSON.stringify(body.limits), body.highlight, body.isPublic, body.sortOrder])
    if (!row) throw notFound('Plan not found')
    if (body.highlight) await db.query('UPDATE plans SET highlight = false WHERE code <> $1', [row.code])
    await publish('plans.changed', { plan: row.code }, [rooms.superAdmin()])
    return planOut(row)
  })

  const addonSchema = z.object({ name: z.string().trim().min(2).max(60), description: z.string().max(300), monthlyPrice: z.number().min(0), currency: z.string().length(3), features: featureList, limitsDelta: limitsSchema.partial(), perUnit: z.boolean(), isPublic: z.boolean(), sortOrder: z.number().int() })
  app.post('/super/addons', sa, async (req, reply) => {
    const body = parse(addonSchema.extend({ code: z.string().trim().regex(/^[a-z0-9_-]{2,30}$/) }), req.body)
    const row = await db.one('INSERT INTO addons (code, name, description, monthly_price, currency, features, limits_delta, per_unit, is_public, sort_order) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *', [body.code, body.name, body.description, body.monthlyPrice, body.currency, body.features, JSON.stringify(body.limitsDelta), body.perUnit, body.isPublic, body.sortOrder])
    await publish('plans.changed', {}, [rooms.superAdmin()])
    reply.code(201)
    return toCamel(row)
  })
  app.put('/super/addons/:code', sa, async (req) => {
    const body = parse(addonSchema, req.body)
    const row = await db.maybeOne('UPDATE addons SET name=$2, description=$3, monthly_price=$4, currency=$5, features=$6, limits_delta=$7, per_unit=$8, is_public=$9, sort_order=$10, updated_at=now() WHERE code=$1 RETURNING *', [(req.params as { code: string }).code, body.name, body.description, body.monthlyPrice, body.currency, body.features, JSON.stringify(body.limitsDelta), body.perUnit, body.isPublic, body.sortOrder])
    if (!row) throw notFound('Add-on not found')
    await publish('plans.changed', { addon: row.code }, [rooms.superAdmin()])
    return toCamel(row)
  })

  app.get('/super/subscriptions', sa, async () => {
    const subs = await db.query<SubRow & { plan_name: string; addon_count: number }>('SELECT s.*, p.name AS plan_name, (SELECT count(*)::int FROM subscription_addons sa WHERE sa.merchant_id = s.merchant_id) AS addon_count FROM subscriptions s JOIN plans p ON p.code = s.plan_code ORDER BY s.created_at DESC')
    return Promise.all(subs.map(async (s) => ({ ...toCamel(s), effectiveStatus: effective(s).status, active: effective(s).active, monthlyValue: await monthlyValue(s) })))
  })

  app.get('/super/subscriptions/:mid', sa, async (req) => {
    const mid = (req.params as { mid: string }).mid
    const sub = await db.maybeOne<SubRow>('SELECT * FROM subscriptions WHERE merchant_id = $1', [mid])
    if (!sub) throw notFound('Subscription not found')
    const [addons, payments, requests] = await Promise.all([
      db.query('SELECT sa.*, a.name, a.monthly_price, a.per_unit FROM subscription_addons sa JOIN addons a ON a.code = sa.addon_code WHERE sa.merchant_id = $1', [mid]),
      db.query('SELECT * FROM payments WHERE merchant_id = $1 ORDER BY paid_at DESC', [mid]),
      db.query('SELECT * FROM change_requests WHERE merchant_id = $1 ORDER BY created_at DESC', [mid]),
    ])
    return { subscription: { ...toCamel(sub), ...effective(sub), monthlyValue: await monthlyValue(sub) }, addons: rowsToCamel(addons), payments: rowsToCamel(payments), requests: rowsToCamel(requests), entitlements: await entitlementsFor(mid) }
  })

  app.patch('/super/subscriptions/:mid', sa, async (req) => {
    const mid = (req.params as { mid: string }).mid
    const body = parse(
      z.object({
        planCode: z.string(), cycle: z.enum(['monthly', 'yearly']), status: z.enum(['trial', 'active', 'past_due', 'suspended', 'cancelled']),
        trialEndsAt: z.coerce.date().nullable(), currentPeriodEnd: z.coerce.date().nullable(), graceDays: z.number().int().min(0).max(60),
        featuresAdd: featureList, featuresRemove: featureList, limitsOverride: limitsSchema.partial(), customPrice: z.number().min(0).nullable(), notes: z.string().max(2000).nullable(),
        addons: addonList,
      }).partial(),
      req.body,
    )
    const cur = await db.maybeOne<SubRow>('SELECT * FROM subscriptions WHERE merchant_id = $1', [mid])
    if (!cur) throw notFound('Subscription not found')
    if (body.planCode && !(await db.maybeOne('SELECT 1 FROM plans WHERE code = $1', [body.planCode]))) throw badRequest('Unknown plan')
    const { addons, ...fields } = body
    const map: Record<string, string> = { planCode: 'plan_code', trialEndsAt: 'trial_ends_at', currentPeriodEnd: 'current_period_end', graceDays: 'grace_days', featuresAdd: 'features_add', featuresRemove: 'features_remove', limitsOverride: 'limits_override', customPrice: 'custom_price' }
    const entries = Object.entries(fields).filter(([, v]) => v !== undefined)
    if (entries.length) {
      const sql = entries.map(([k], i) => `${map[k] ?? k} = $${i + 2}`).join(', ')
      await db.query(`UPDATE subscriptions SET ${sql}, updated_at = now() WHERE merchant_id = $1`, [mid, ...entries.map(([k, v]) => (k === 'limitsOverride' ? JSON.stringify(v) : v))])
    }
    if (addons) await setAddons(mid, addons)
    await callService('identity', '/internal/audit', { body: { merchantId: mid, actorName: req.auth?.typ === 'user' ? req.auth.name : 'super admin', action: 'billing.subscription_updated', meta: body } }).catch(() => {})
    await changed(mid, 'super_update')
    return entitlementsFor(mid)
  })

  /** Records a payment and extends the paid period by one cycle (or `months`). */
  app.post('/super/subscriptions/:mid/payments', sa, async (req, reply) => {
    const mid = (req.params as { mid: string }).mid
    const body = parse(z.object({ amount: z.number().min(0).optional(), method: z.enum(['cash', 'bank_transfer', 'card', 'online', 'other']).default('bank_transfer'), reference: z.string().max(120).optional(), notes: z.string().max(500).optional(), months: z.number().int().min(1).max(36).optional() }), req.body)
    const sub = await db.maybeOne<SubRow>('SELECT * FROM subscriptions WHERE merchant_id = $1', [mid])
    if (!sub) throw notFound('Subscription not found')
    const plan = await db.one<PlanRow>('SELECT * FROM plans WHERE code = $1', [sub.plan_code])
    const months = body.months ?? (sub.cycle === 'yearly' ? 12 : 1)
    const start = new Date(Math.max(Date.now(), sub.current_period_end?.getTime() ?? 0))
    const end = new Date(start)
    end.setMonth(end.getMonth() + months)
    const amount = body.amount ?? round2((await monthlyValue(sub)) * months)
    const payment = await db.tx(async (t) => {
      const p = await t.one('INSERT INTO payments (merchant_id, amount, currency, method, reference, period_start, period_end, notes, recorded_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *', [mid, amount, plan.currency, body.method, body.reference ?? null, start, end, body.notes ?? null, req.auth?.typ === 'user' ? req.auth.name : null])
      await t.query("UPDATE subscriptions SET status = 'active', current_period_end = $2, updated_at = now() WHERE merchant_id = $1", [mid, end])
      return p
    })
    await callService('identity', '/internal/audit', { body: { merchantId: mid, actorName: req.auth?.typ === 'user' ? req.auth.name : 'super admin', action: 'billing.payment_recorded', target: `${plan.currency} ${amount}`, meta: { months, method: body.method } } }).catch(() => {})
    await changed(mid, 'payment')
    reply.code(201)
    return toCamel(payment)
  })

  app.get('/super/payments', sa, async () => rowsToCamel(await db.query('SELECT * FROM payments ORDER BY paid_at DESC LIMIT 500')))

  app.get('/super/requests', sa, async () => rowsToCamel(await db.query("SELECT * FROM change_requests ORDER BY (status = 'open') DESC, created_at DESC LIMIT 200")))

  app.patch('/super/requests/:id', sa, async (req) => {
    const body = parse(z.object({ status: z.enum(['done', 'declined']), apply: z.boolean().default(false) }), req.body)
    const r = await db.maybeOne('SELECT * FROM change_requests WHERE id = $1', [(req.params as { id: string }).id])
    if (!r) throw notFound('Request not found')
    if (body.apply && body.status === 'done') {
      await db.query('UPDATE subscriptions SET plan_code = COALESCE($2, plan_code), cycle = COALESCE($3, cycle), updated_at = now() WHERE merchant_id = $1', [r.merchant_id, r.plan_code, r.cycle])
      if (Array.isArray(r.addons) && r.addons.length) await setAddons(r.merchant_id, r.addons)
      await changed(r.merchant_id, 'request_applied')
    }
    const row = await db.one("UPDATE change_requests SET status = $2, resolved_at = now() WHERE id = $1 RETURNING *", [r.id, body.status])
    return toCamel(row)
  })

  app.get('/super/leads', sa, async () => rowsToCamel(await db.query('SELECT * FROM leads ORDER BY created_at DESC LIMIT 500')))
  app.patch('/super/leads/:id', sa, async (req) => {
    const body = parse(z.object({ status: z.enum(['new', 'contacted', 'won', 'lost']) }), req.body)
    const row = await db.maybeOne('UPDATE leads SET status = $2 WHERE id = $1 RETURNING *', [(req.params as { id: string }).id, body.status])
    if (!row) throw notFound('Lead not found')
    return toCamel(row)
  })

  app.get('/super/stats', sa, async () => {
    const subs = await db.query<SubRow>('SELECT * FROM subscriptions')
    let mrr = 0
    const byPlan: Record<string, number> = {}
    const byStatus: Record<string, number> = {}
    for (const s of subs) {
      const eff = effective(s)
      byStatus[eff.status] = (byStatus[eff.status] ?? 0) + 1
      byPlan[s.plan_code] = (byPlan[s.plan_code] ?? 0) + 1
      if (eff.status === 'active' || (eff.status === 'past_due' && eff.active)) mrr += await monthlyValue(s)
    }
    const revenue = await db.query<{ month: string; total: number }>("SELECT to_char(date_trunc('month', paid_at), 'YYYY-MM') AS month, sum(amount) AS total FROM payments WHERE paid_at > now() - interval '12 months' GROUP BY 1 ORDER BY 1")
    const openRequests = (await db.one<{ n: number }>("SELECT count(*)::int AS n FROM change_requests WHERE status = 'open'")).n
    const newLeads = (await db.one<{ n: number }>("SELECT count(*)::int AS n FROM leads WHERE status = 'new'")).n
    const dueSoon = subs.filter((s) => s.status === 'active' && s.current_period_end && s.current_period_end.getTime() - Date.now() < 7 * DAY && s.current_period_end.getTime() > Date.now()).length
    return { mrr: round2(mrr), arr: round2(mrr * 12), byPlan, byStatus, revenue, openRequests, newLeads, dueSoon, total: subs.length }
  })
}

async function internalRoutes(app: FastifyInstance) {
  const internal = { preHandler: requireInternal }
  app.get('/internal/entitlements/:mid', internal, async (req) => entitlementsFor((req.params as { mid: string }).mid))

  app.post('/internal/subscriptions', internal, async (req) => {
    const body = parse(z.object({ merchantId: z.string().uuid(), planCode: z.string(), cycle: z.enum(['monthly', 'yearly']), status: z.enum(['trial', 'active']) }), req.body)
    if (!(await db.maybeOne('SELECT 1 FROM plans WHERE code = $1', [body.planCode]))) throw badRequest('Unknown plan')
    const trialEnds = new Date(Date.now() + 30 * DAY)
    const periodEnd = new Date()
    periodEnd.setMonth(periodEnd.getMonth() + (body.cycle === 'yearly' ? 12 : 1))
    await db.query(
      'INSERT INTO subscriptions (merchant_id, plan_code, cycle, status, trial_ends_at, current_period_end) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (merchant_id) DO NOTHING',
      [body.merchantId, body.planCode, body.cycle, body.status, body.status === 'trial' ? trialEnds : null, body.status === 'active' ? periodEnd : null],
    )
    await changed(body.merchantId, 'created')
    return { ok: true }
  })

  app.post('/internal/subscriptions/:mid/suspend', internal, async (req) => {
    const { suspended } = parse(z.object({ suspended: z.boolean() }), req.body)
    const mid = (req.params as { mid: string }).mid
    const sub = await db.maybeOne<SubRow>('SELECT * FROM subscriptions WHERE merchant_id = $1', [mid])
    if (!sub) throw notFound('Subscription not found')
    // Reactivating goes back to trial if the trial had not ended, otherwise to active (the period end decides access).
    const next = suspended ? 'suspended' : sub.trial_ends_at && sub.trial_ends_at.getTime() > Date.now() && !sub.current_period_end ? 'trial' : 'active'
    await db.query('UPDATE subscriptions SET status = $2, updated_at = now() WHERE merchant_id = $1', [mid, next])
    await changed(mid, suspended ? 'suspended' : 'reactivated')
    return { ok: true, status: next }
  })

  app.delete('/internal/merchants/:mid', internal, async (req) => {
    await db.query('DELETE FROM subscriptions WHERE merchant_id = $1', [(req.params as { mid: string }).mid])
    return { ok: true }
  })
}

/** Daily renewal reminders to owners (sent through the print-notify service's mailer). */
function startReminders() {
  const run = async () => {
    try {
      const due = await db.query<SubRow & { plan_name: string }>(
        `SELECT s.*, p.name AS plan_name FROM subscriptions s JOIN plans p ON p.code = s.plan_code
         WHERE s.status IN ('active','trial')
           AND COALESCE(s.current_period_end, s.trial_ends_at) < now() + interval '7 days'
           AND (s.last_reminder_at IS NULL OR s.last_reminder_at < now() - interval '1 day')`,
      )
      for (const s of due) {
        const ends = s.current_period_end ?? s.trial_ends_at
        if (!ends) continue
        const owners = await callService<{ email: string; name: string }[]>('identity', `/internal/owners/${s.merchant_id}`).catch(() => [])
        if (!owners.length) continue
        const overdue = ends.getTime() < Date.now()
        const what = s.status === 'trial' ? 'free trial' : `${s.plan_name} subscription`
        await callService('print', '/internal/email', {
          body: {
            to: owners.map((o) => o.email),
            subject: overdue ? `Your ${what} has ended` : `Your ${what} ends on ${ends.toDateString()}`,
            text: `Hello ${owners[0].name},\n\nYour ${what} ${overdue ? 'ended' : 'ends'} on ${ends.toDateString()}. Open the admin portal → My plan to renew and keep your POS and QR ordering running.\n\nThank you.`,
          },
        }).catch(() => {})
        await db.query('UPDATE subscriptions SET last_reminder_at = now() WHERE merchant_id = $1', [s.merchant_id])
      }
    } catch (err) {
      console.error('[billing] reminders failed', (err as Error).message)
    }
  }
  setTimeout(run, 30_000)
  setInterval(run, 60 * 60_000)
}

await migrate(db, MIGRATIONS)
await seedCatalog()
await createService('billing', async (app) => {
  await publicRoutes(app)
  await merchantRoutes(app)
  await superRoutes(app)
  await internalRoutes(app)
})
startReminders()
