import crypto from 'node:crypto'
import jwt from 'jsonwebtoken'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { env } from './env'
import { forbidden, unauthorized } from './errors'
import type { DeviceType, Role } from './features'

/**
 * Token kinds:
 *  - user:   a signed-in person (super admin, owner, manager, or staff after PIN login on a device)
 *  - device: a paired POS / kiosk / KDS / display. Long-lived; staff sign in on top of it with a PIN.
 */
export type UserClaims = {
  typ: 'user'
  sub: string
  name: string
  role: Role
  mid: string | null // merchant id (null for super admins)
  oid?: string | null // outlet the session is bound to (POS/staff sessions)
  did?: string | null // device the staff signed in on
  imp?: string | null // super admin id when impersonating a merchant owner
}
export type DeviceClaims = {
  typ: 'device'
  sub: string // device id
  name: string
  dtype: DeviceType
  mid: string
  oid: string
}
export type Claims = UserClaims | DeviceClaims

declare module 'fastify' {
  interface FastifyRequest {
    auth: Claims | null
  }
}

export function signToken(claims: Claims, expiresIn: jwt.SignOptions['expiresIn'] = '12h') {
  return jwt.sign(claims, env.jwtSecret, { expiresIn })
}

export function verifyToken(token: string): Claims | null {
  try {
    const decoded = jwt.verify(token, env.jwtSecret) as Claims & { iat?: number; exp?: number }
    if (decoded.typ !== 'user' && decoded.typ !== 'device') return null
    return decoded
  } catch {
    return null
  }
}

export function tokenFromRequest(req: FastifyRequest) {
  const header = req.headers.authorization ?? ''
  return header.startsWith('Bearer ') ? header.slice(7) : null
}

/** onRequest hook: decodes the bearer token if present. Route guards decide what is required. */
export async function decodeAuth(req: FastifyRequest) {
  const token = tokenFromRequest(req)
  req.auth = token ? verifyToken(token) : null
}

/* ---- Guards (use as preHandler) ---- */

type Guard = (req: FastifyRequest, reply: FastifyReply) => Promise<void>

export const requireAuth: Guard = async (req) => {
  if (!req.auth) throw unauthorized()
}

/** A signed-in person with one of the roles. Super admins pass every role check. */
export function requireRole(...roles: Role[]): Guard {
  return async (req) => {
    const a = req.auth
    if (!a || a.typ !== 'user') throw unauthorized()
    if (a.role === 'super_admin') return
    if (roles.length && !roles.includes(a.role)) throw forbidden()
  }
}

export const requireSuperAdmin: Guard = async (req) => {
  const a = req.auth
  if (!a || a.typ !== 'user') throw unauthorized()
  if (a.role !== 'super_admin') throw forbidden('Super admin access required')
}

/** A merchant-scoped caller: staff/owner token or a paired device. Optionally limited to roles / device types. */
export function requireMerchant(opts: { roles?: Role[]; devices?: DeviceType[] } = {}): Guard {
  return async (req) => {
    const a = req.auth
    if (!a) throw unauthorized()
    if (!a.mid) throw forbidden('Open a restaurant first (super admins use "Log in as")')
    if (a.typ === 'device') {
      if (!opts.devices || (opts.devices.length && !opts.devices.includes(a.dtype))) throw forbidden('This device cannot do that. Ask staff to sign in.')
      return
    }
    if (opts.roles?.length && !opts.roles.includes(a.role) && a.role !== 'super_admin') throw forbidden()
  }
}

/** Internal service-to-service calls carry x-internal-key; browsers never see it (the gateway blocks /internal). */
export const requireInternal: Guard = async (req) => {
  const key = req.headers['x-internal-key']
  const expected = env.internalKey
  if (typeof key !== 'string' || key.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(key), Buffer.from(expected))) {
    throw forbidden('Internal endpoint')
  }
}

export function merchantId(req: FastifyRequest): string {
  const mid = req.auth?.mid
  if (!mid) throw forbidden('No restaurant selected')
  return mid
}

export function actorName(req: FastifyRequest) {
  const a = req.auth
  if (!a) return 'guest'
  return a.typ === 'device' ? `${a.name} (device)` : a.name
}
