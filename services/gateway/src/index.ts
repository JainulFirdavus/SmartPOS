import Fastify from 'fastify'
import proxy from '@fastify/http-proxy'
import rateLimit from '@fastify/rate-limit'
import cors from '@fastify/cors'
import { env, type ServiceName } from '@rp/common'

/**
 * API gateway: the only port browsers, phones, kiosks and POS devices talk to.
 *   /api/<service>/*  -> that service (prefix stripped)
 *   /socket.io/*      -> realtime service (websocket upgrade)
 * Internal endpoints (/internal/*) are never exposed.
 */
const ROUTES: { prefix: string; service: ServiceName }[] = [
  { prefix: '/api/identity', service: 'identity' },
  { prefix: '/api/billing', service: 'billing' },
  { prefix: '/api/catalog', service: 'catalog' },
  { prefix: '/api/orders', service: 'orders' },
  { prefix: '/api/print', service: 'print' },
]

const app = Fastify({ logger: { level: process.env.LOG_LEVEL ?? 'warn' }, trustProxy: true, bodyLimit: 12 * 1024 * 1024 })

await app.register(cors, { origin: true, credentials: true })
await app.register(rateLimit, {
  global: true,
  max: 600,
  timeWindow: '1 minute',
  // Logins and guest order placement get much tighter limits (see onRoute-like check below).
  keyGenerator: (req) => req.ip,
})

// Block internal endpoints and tighten limits on sensitive public routes.
const strict = new Map<string, number>()
app.addHook('onRequest', async (req, reply) => {
  const url = req.url.split('?')[0]
  if (/^\/api\/[^/]+\/internal(\/|$)/.test(url)) return reply.code(404).send({ error: 'Not found' })
  const sensitive = /^\/api\/identity\/auth\/(login|signup|pin)|^\/api\/identity\/devices\/pair|^\/api\/orders\/public\/.+\/orders$/.test(url) && req.method === 'POST'
  if (sensitive) {
    const key = `${req.ip}:${url}`
    const minute = Math.floor(Date.now() / 60000)
    const bucket = `${key}:${minute}`
    const count = (strict.get(bucket) ?? 0) + 1
    strict.set(bucket, count)
    if (strict.size > 5000) for (const k of strict.keys()) if (!k.endsWith(`:${minute}`)) strict.delete(k)
    if (count > 20) return reply.code(429).send({ error: 'Too many attempts. Please wait a minute and try again.' })
  }
})

for (const { prefix, service } of ROUTES) {
  await app.register(proxy, {
    upstream: env.serviceUrl(service),
    prefix,
    rewritePrefix: '',
    http2: false,
    replyOptions: {
      onError: (reply) => {
        reply.code(503).send({ error: `The ${service} service is starting or unavailable. Please try again in a moment.`, code: 'service_unavailable' })
      },
    },
  })
}

await app.register(proxy, {
  upstream: env.serviceUrl('realtime'),
  prefix: '/socket.io',
  rewritePrefix: '/socket.io',
  websocket: true,
})

app.get('/api/health', async () => {
  const services: ServiceName[] = ['identity', 'billing', 'catalog', 'orders', 'realtime', 'print']
  const results = await Promise.all(
    services.map(async (s) => {
      const started = Date.now()
      try {
        const res = await fetch(`${env.serviceUrl(s)}/health`, { signal: AbortSignal.timeout(2500) })
        return { service: s, ok: res.ok, ms: Date.now() - started }
      } catch {
        return { service: s, ok: false, ms: Date.now() - started }
      }
    }),
  )
  return { ok: results.every((r) => r.ok), gateway: true, services: results, time: new Date().toISOString() }
})

const port = env.port('gateway')
await app.listen({ port, host: '0.0.0.0' })
console.log(`✓ gateway listening on http://0.0.0.0:${port}`)
