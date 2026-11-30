import type { FastifyRequest } from 'fastify'
import { subscribe } from './bus'
import { forbidden, planRequired } from './errors'
import { FEATURE_KEYS, UNLIMITED, hasFeature, withinLimit, type Entitlements, type FeatureKey, type Limits } from './features'
import { callService } from './internal'

/** Entitlements come from the billing service and are cached for 30 s; a "subscription.changed" event clears the cache. */
const cache = new Map<string, { at: number; value: Entitlements }>()
const TTL = 30_000
let listening = false

function listen() {
  if (listening) return
  listening = true
  subscribe((event) => {
    const mid = event.data?.merchantId
    if (mid) cache.delete(mid)
    else cache.clear()
  }, (type) => type.startsWith('subscription.') || type === 'plans.changed')
}

export async function getEntitlements(merchantId: string): Promise<Entitlements> {
  listen()
  const hit = cache.get(merchantId)
  if (hit && Date.now() - hit.at < TTL) return hit.value
  const value = await callService<Entitlements>('billing', `/internal/entitlements/${encodeURIComponent(merchantId)}`)
  cache.set(merchantId, { at: Date.now(), value })
  return value
}

/** A super admin's "log in as" session (token carries `imp`). It bypasses plan, add-on, limit and subscription checks. */
export function isSupportSession(req: FastifyRequest | null | undefined) {
  const a = req?.auth
  return !!a && a.typ === 'user' && !!a.imp
}

/** Every feature on, every limit unlimited — what a support session sees. */
export function fullAccess(e: Entitlements): Entitlements {
  return { ...e, active: true, features: [...FEATURE_KEYS], limits: Object.fromEntries(Object.keys(e.limits).map((k) => [k, UNLIMITED])) as Limits }
}

/** Entitlements for the caller's restaurant (full access for support sessions). */
export async function entitlementsFor(req: FastifyRequest): Promise<Entitlements> {
  const mid = req.auth?.mid
  if (!mid) throw forbidden('No restaurant selected')
  const e = await getEntitlements(mid)
  return isSupportSession(req) ? fullAccess(e) : e
}

/** Pass the request (preferred) so support sessions skip the check, or a merchant id for guest / system calls. */
type Scope = string | FastifyRequest

async function resolve(scope: Scope) {
  if (typeof scope === 'string') return getEntitlements(scope)
  return entitlementsFor(scope)
}

export async function assertFeature(scope: Scope, key: FeatureKey, message?: string) {
  const e = await resolve(scope)
  if (!e.active) throw planRequired(key, 'This restaurant’s subscription is not active. Renew it to continue.')
  if (!hasFeature(e, key)) throw planRequired(key, message)
  return e
}

export async function assertLimit(scope: Scope, limit: keyof Limits, used: number, label: string) {
  const e = await resolve(scope)
  if (!withinLimit(e.limits[limit], used)) {
    throw planRequired(limit, `Your plan allows ${e.limits[limit]} ${label}. Upgrade your plan or buy an add-on to add more.`)
  }
  return e
}

/** preHandler: the caller's restaurant must have the feature. */
export function requireFeature(key: FeatureKey, message?: string) {
  return async (req: FastifyRequest) => {
    await assertFeature(req, key, message)
  }
}
