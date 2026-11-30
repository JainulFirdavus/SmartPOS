import { config } from 'dotenv'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

/** Repo root (packages/common/src -> ../../..). Every service reads the one root .env file. */
export const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
config({ path: path.join(ROOT_DIR, '.env'), quiet: true })

const str = (key: string, fallback = '') => process.env[key]?.trim() || fallback
const num = (key: string, fallback: number) => Number(process.env[key]) || fallback

export type ServiceName = 'gateway' | 'identity' | 'billing' | 'catalog' | 'orders' | 'realtime' | 'print'
export type DbName = 'identity' | 'billing' | 'catalog' | 'orders' | 'print' | 'bus'

const DEFAULT_PORTS: Record<ServiceName, number> = { gateway: 8080, identity: 4001, billing: 4002, catalog: 4003, orders: 4004, realtime: 4005, print: 4006 }

export const env = {
  get jwtSecret() {
    const secret = str('JWT_SECRET')
    if (!secret || secret.startsWith('change-me')) {
      if (process.env.NODE_ENV === 'production') throw new Error('JWT_SECRET must be set in production')
    }
    return secret || 'dev-insecure-secret'
  },
  get internalKey() { return str('INTERNAL_KEY', 'dev-internal-key') },
  get publicWebUrl() { return str('PUBLIC_WEB_URL', 'http://localhost:3100').replace(/\/$/, '') },
  get dataDir() {
    const dir = path.resolve(ROOT_DIR, str('DATA_DIR', './data'))
    fs.mkdirSync(dir, { recursive: true })
    return dir
  },
  port(name: ServiceName) { return num(`${name === 'print' ? 'PRINT' : name.toUpperCase()}_PORT`, DEFAULT_PORTS[name]) },
  /** Services talk to each other directly on localhost, never through the gateway. */
  serviceUrl(name: ServiceName) {
    return str(`${name.toUpperCase()}_URL`, `http://127.0.0.1:${this.port(name)}`).replace(/\/$/, '')
  },
  databaseUrl(name: DbName) {
    return str(`${name.toUpperCase()}_DATABASE_URL`) || `${str('PG_BASE_URL', 'postgresql://localhost:5432').replace(/\/$/, '')}/rp_${name}`
  },
  mail: {
    get host() { return str('MAIL_HOST') },
    get port() { return num('MAIL_PORT', 587) },
    get secure() { return str('MAIL_SECURE') === 'true' },
    get user() { return str('MAIL_USER') },
    get password() { return str('MAIL_PASSWORD') },
    get from() { return str('MAIL_FROM', 'Restaurant POS <no-reply@example.com>') },
  },
  str,
}
