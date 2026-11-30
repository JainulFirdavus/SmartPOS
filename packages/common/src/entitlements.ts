import type { FastifyRequest } from 'fastify'
import { subscribe } from './bus'
import { forbidden, planRequired } from './errors'
import { hasFeature, withinLimit, type Entitlements, type FeatureKey, type Limits } from './features'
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

export async function assertFeature(merchantId: string, key: FeatureKey, message?: string) {
  const e = await getEntitlements(merchantId)
  if (!e.active) throw planRequired(key, 'This restaurant’s subscription is not active. Renew it to continue.')
  if (!hasFeature(e, key)) throw planRequired(key, message)
  return e
}

export async function assertLimit(merchantId: string, limit: keyof Limits, used: number, label: string) {
  const e = await getEntitlements(merchantId)
  if (!withinLimit(e.limits[limit], used)) {
    throw planRequired(limit, `Your plan allows ${e.limits[limit]} ${label}. Upgrade your plan or buy an add-on to add more.`)
  }
  return e
}

/** preHandler: the caller's restaurant must have the feature. */
export function requireFeature(key: FeatureKey, message?: string) {
  return async (req: FastifyRequest) => {
    const mid = req.auth?.mid
    if (!mid) throw forbidden('No restaurant selected')
    await assertFeature(mid, key, message)
  }
}
