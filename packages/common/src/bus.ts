import pg from 'pg'
import { createDb, type Db } from './db'
import { env } from './env'

/**
 * Event bus on Postgres LISTEN/NOTIFY. Every event is written to rp_bus.outbox (so payloads of any size and a
 * short replay window exist) and its id is NOTIFYed on channel "rp_events". Subscribers fetch the row by id.
 *
 * rooms: socket.io rooms the realtime service should emit to, e.g. ["m:<merchantId>", "o:<outletId>", "track:<token>"].
 */
export type BusEvent<T = any> = { id: number; type: string; data: T; rooms: string[]; createdAt: string }

const CHANNEL = 'rp_events'
let busDb: Db | null = null
const db = () => (busDb ??= createDb('bus'))

export const BUS_SCHEMA = `
CREATE TABLE IF NOT EXISTS outbox (
  id bigserial PRIMARY KEY,
  type text NOT NULL,
  data jsonb NOT NULL DEFAULT '{}',
  rooms text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS outbox_created_idx ON outbox (created_at);
`

export async function publish(type: string, data: unknown, rooms: string[] = []) {
  try {
    const row = await db().one<{ id: number }>('INSERT INTO outbox (type, data, rooms) VALUES ($1, $2, $3) RETURNING id', [type, JSON.stringify(data ?? {}), rooms])
    await db().query('SELECT pg_notify($1, $2)', [CHANNEL, String(row.id)])
  } catch (err) {
    // Events are best-effort notifications; the request that triggered them has already succeeded.
    console.error(`[bus] publish ${type} failed:`, (err as Error).message)
  }
}

/** Subscribes to all events. Reconnects automatically. Returns a stop function. */
export function subscribe(handler: (event: BusEvent) => void | Promise<void>, filter?: (type: string) => boolean) {
  let client: pg.Client | null = null
  let stopped = false
  let retry = 1000

  const connect = async () => {
    if (stopped) return
    client = new pg.Client({ connectionString: env.databaseUrl('bus') })
    client.on('error', () => {})
    client.on('end', () => {
      if (!stopped) setTimeout(connect, retry)
      retry = Math.min(retry * 2, 15000)
    })
    client.on('notification', async (msg) => {
      if (msg.channel !== CHANNEL || !msg.payload) return
      try {
        const row = await db().maybeOne<{ id: number; type: string; data: any; rooms: string[]; created_at: Date }>('SELECT * FROM outbox WHERE id = $1', [Number(msg.payload)])
        if (!row || (filter && !filter(row.type))) return
        await handler({ id: row.id, type: row.type, data: row.data, rooms: row.rooms, createdAt: row.created_at.toISOString() })
      } catch (err) {
        console.error('[bus] handler failed:', (err as Error).message)
      }
    })
    try {
      await client.connect()
      await client.query(`LISTEN ${CHANNEL}`)
      retry = 1000
    } catch (err) {
      console.error('[bus] connect failed, retrying:', (err as Error).message)
      client.removeAllListeners('end')
      setTimeout(connect, retry)
      retry = Math.min(retry * 2, 15000)
    }
  }
  void connect()
  return () => {
    stopped = true
    void client?.end().catch(() => {})
  }
}

/** Deletes events older than a day (called periodically by the realtime service). */
export async function pruneOutbox() {
  await db().query("DELETE FROM outbox WHERE created_at < now() - interval '1 day'")
}

/* Room name helpers so every service builds them the same way. */
export const rooms = {
  merchant: (mid: string) => `m:${mid}`,
  outlet: (oid: string) => `o:${oid}`,
  track: (token: string) => `track:${token}`,
  menu: (slug: string) => `menu:${slug}`,
  superAdmin: () => 'super',
}
