import Fastify, { type FastifyInstance } from 'fastify'
import cors from '@fastify/cors'
import { ZodError, type ZodType } from 'zod'
import { decodeAuth } from './auth'
import { env, type ServiceName } from './env'
import { HttpError, badRequest } from './errors'

/**
 * Standard microservice bootstrap: JSON errors, auth decoding, health check, graceful shutdown.
 * Routes are mounted without a prefix; the gateway strips "/api/<service>".
 */
export async function createService(name: ServiceName, register: (app: FastifyInstance) => Promise<void> | void, opts: { host?: string; bodyLimit?: number } = {}) {
  const app = Fastify({
    logger: { level: process.env.LOG_LEVEL ?? 'warn', transport: undefined },
    bodyLimit: opts.bodyLimit ?? 2 * 1024 * 1024,
    trustProxy: true,
  })
  await app.register(cors, { origin: true, credentials: true })
  app.decorateRequest('auth', null)
  app.addHook('onRequest', decodeAuth)

  app.setErrorHandler((err: unknown, req, reply) => {
    if (err instanceof ZodError) {
      const first = err.issues[0]
      const field = first?.path.join('.')
      return reply.status(400).send({ error: field ? `${field}: ${first.message}` : first?.message ?? 'Invalid request', code: 'validation', details: err.issues })
    }
    if (err instanceof HttpError) return reply.status(err.status).send({ error: err.message, code: err.code, details: err.details })
    const e = err as { statusCode?: number; message?: string; code?: string }
    // Postgres unique violation
    if (e.code === '23505') return reply.status(409).send({ error: 'That already exists', code: 'conflict' })
    if (e.code === '22P02') return reply.status(400).send({ error: 'Invalid id', code: 'bad_request' })
    if (e.statusCode && e.statusCode < 500) return reply.status(e.statusCode).send({ error: e.message, code: e.code })
    req.log.error(err)
    console.error(`[${name}]`, err)
    return reply.status(500).send({ error: 'Something went wrong on our side. Please try again.', code: 'internal' })
  })

  app.get('/health', async () => ({ ok: true, service: name, time: new Date().toISOString() }))
  await register(app)

  const port = env.port(name)
  const host = opts.host ?? '127.0.0.1'
  await app.listen({ port, host })
  console.log(`✓ ${name} service listening on http://${host}:${port}`)

  const shutdown = async () => {
    await app.close().catch(() => {})
    process.exit(0)
  }
  process.once('SIGINT', shutdown)
  process.once('SIGTERM', shutdown)
  return app
}

/** Parses input with a zod schema; throws a 400 with the first problem. */
export function parse<T>(schema: ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data ?? {})
  if (!result.success) throw result.error
  return result.data
}

export function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw badRequest(message)
}
