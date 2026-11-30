import fs from 'node:fs'
import path from 'node:path'
import pg from 'pg'
import { env, type DbName } from './env'

// numeric/bigint come back as strings by default; money columns are numeric(12,2) and counts are bigint.
pg.types.setTypeParser(pg.types.builtins.NUMERIC, (v) => (v === null ? null : Number(v)))
pg.types.setTypeParser(pg.types.builtins.INT8, (v) => (v === null ? null : Number(v)))

export type Queryable = { query: pg.Pool['query'] }

export type Db = {
  pool: pg.Pool
  query<T = any>(sql: string, params?: unknown[]): Promise<T[]>
  one<T = any>(sql: string, params?: unknown[]): Promise<T>
  maybeOne<T = any>(sql: string, params?: unknown[]): Promise<T | null>
  tx<T>(fn: (q: Tx) => Promise<T>): Promise<T>
  close(): Promise<void>
}

export type Tx = Omit<Db, 'tx' | 'close' | 'pool'> & { client: pg.PoolClient }

function wrap(runner: Queryable) {
  const query = async <T>(sql: string, params: unknown[] = []) => (await runner.query(sql, params)).rows as T[]
  return {
    query,
    async one<T>(sql: string, params: unknown[] = []) {
      const rows = await query<T>(sql, params)
      if (!rows[0]) throw new Error('Expected one row, got none')
      return rows[0]
    },
    async maybeOne<T>(sql: string, params: unknown[] = []) {
      return (await query<T>(sql, params))[0] ?? null
    },
  }
}

export function createDb(name: DbName, connectionString = env.databaseUrl(name)): Db {
  const pool = new pg.Pool({ connectionString, max: 10 })
  pool.on('error', (err) => console.error(`[db:${name}] idle client error`, err.message))
  return {
    pool,
    ...wrap(pool),
    async tx(fn) {
      const client = await pool.connect()
      try {
        await client.query('BEGIN')
        const result = await fn({ client, ...wrap(client) } as Tx)
        await client.query('COMMIT')
        return result
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {})
        throw err
      } finally {
        client.release()
      }
    },
    close: () => pool.end(),
  }
}

/** Creates the database if it does not exist (connects to the server's "postgres" database). */
export async function ensureDatabase(name: DbName) {
  const url = new URL(env.databaseUrl(name))
  const dbName = url.pathname.replace(/^\//, '')
  url.pathname = '/postgres'
  const client = new pg.Client({ connectionString: url.toString() })
  await client.connect()
  try {
    const exists = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName])
    if (!exists.rowCount) await client.query(`CREATE DATABASE "${dbName.replace(/"/g, '')}"`)
    return !exists.rowCount
  } finally {
    await client.end()
  }
}

export async function dropDatabase(name: DbName) {
  const url = new URL(env.databaseUrl(name))
  const dbName = url.pathname.replace(/^\//, '')
  url.pathname = '/postgres'
  const client = new pg.Client({ connectionString: url.toString() })
  await client.connect()
  try {
    await client.query(`DROP DATABASE IF EXISTS "${dbName.replace(/"/g, '')}" WITH (FORCE)`)
  } finally {
    await client.end()
  }
}

/** Applies every *.sql file in `dir` once, in name order, each in its own transaction. */
export async function migrate(db: Db, dir: string) {
  await db.query('CREATE TABLE IF NOT EXISTS _migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())')
  const done = new Set((await db.query<{ name: string }>('SELECT name FROM _migrations')).map((r) => r.name))
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()
  const applied: string[] = []
  for (const file of files) {
    if (done.has(file)) continue
    const sql = fs.readFileSync(path.join(dir, file), 'utf8')
    await db.tx(async (t) => {
      await t.query(sql)
      await t.query('INSERT INTO _migrations (name) VALUES ($1)', [file])
    })
    applied.push(file)
  }
  return applied
}

/** Builds "SET a = $2, b = $3" from a partial object, mapping camelCase keys to snake_case columns. */
export function updateSet(data: Record<string, unknown>, startIndex = 1, columnMap: Record<string, string> = {}) {
  const entries = Object.entries(data).filter(([, v]) => v !== undefined)
  const sql = entries.map(([k], i) => `${columnMap[k] ?? snake(k)} = $${startIndex + i}`).join(', ')
  return { sql, values: entries.map(([, v]) => (v !== null && typeof v === 'object' && !(v instanceof Date) && !Array.isArray(v) ? JSON.stringify(v) : v)), count: entries.length }
}

export const snake = (s: string) => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)
export const camel = (s: string) => s.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase())

/** Converts a row's snake_case keys to camelCase for API responses. */
export function toCamel(row: Record<string, unknown> | null | undefined): any {
  if (!row) return row
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(row)) out[camel(k)] = v
  return out
}
export const rowsToCamel = (rows: Record<string, unknown>[]): any[] => rows.map((r) => toCamel(r))
