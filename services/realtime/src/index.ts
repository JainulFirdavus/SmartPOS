import http from 'node:http'
import { Server, type Socket } from 'socket.io'
import { BUS_SCHEMA, createDb, env, pruneOutbox, rooms, subscribe, verifyToken, type Claims } from '@rp/common'

/**
 * Realtime gateway. Screens connect through the API gateway (/socket.io) and join rooms based on their token:
 *   staff / owners      -> m:<merchant>  (+ o:<outlet> when bound to one)
 *   paired devices      -> m:<merchant>, o:<outlet>
 *   super admins        -> super
 *   guests (no token)   -> track:<order token>, menu:<slug>  (via "watch" messages)
 * Every bus event is emitted to the rooms the publishing service listed.
 * POS ↔ customer display mirroring uses relay events inside a device pair room.
 */
const server = http.createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ ok: true, service: 'realtime', clients: io.engine.clientsCount }))
    return
  }
  res.writeHead(404).end()
})

const io = new Server(server, { cors: { origin: true, credentials: true }, pingInterval: 20000, pingTimeout: 20000 })

io.use((socket, next) => {
  const token = socket.handshake.auth?.token
  ;(socket.data as { claims: Claims | null }).claims = typeof token === 'string' && token ? verifyToken(token) : null
  next()
})

io.on('connection', (socket: Socket) => {
  const claims = (socket.data as { claims: Claims | null }).claims
  if (claims?.typ === 'user' && claims.role === 'super_admin' && !claims.mid) socket.join(rooms.superAdmin())
  if (claims?.mid) socket.join(rooms.merchant(claims.mid))
  if (claims?.typ === 'device') socket.join(rooms.outlet(claims.oid))
  if (claims?.typ === 'user' && claims.oid) socket.join(rooms.outlet(claims.oid))

  // Guests: follow an order or a menu. Tokens are unguessable, so knowing one is enough.
  socket.on('watch', (data: { track?: string; menu?: string; outlet?: string }) => {
    if (typeof data?.track === 'string' && /^[\w-]{8,40}$/.test(data.track)) socket.join(rooms.track(data.track))
    if (typeof data?.menu === 'string' && /^[a-z0-9-]{1,80}$/.test(data.menu)) socket.join(rooms.menu(data.menu))
    // Staff signed in on the admin portal may watch one outlet.
    if (typeof data?.outlet === 'string' && claims?.mid && claims.typ === 'user') socket.join(rooms.outlet(data.outlet))
  })

  // POS terminal ↔ customer display pairing ("display:<merchant>:<code>"). Only merchant members may join or send.
  socket.on('display:join', (data: { code?: string }) => {
    if (!claims?.mid || typeof data?.code !== 'string') return
    socket.join(`display:${claims.mid}:${data.code.slice(0, 20)}`)
  })
  for (const event of ['cart:update', 'sale:complete', 'display:message', 'display:request']) {
    socket.on(event, (data: { code?: string; payload?: unknown }) => {
      if (!claims?.mid || typeof data?.code !== 'string') return
      socket.to(`display:${claims.mid}:${data.code.slice(0, 20)}`).emit(event, data.payload ?? null)
    })
  }
})

// Make sure the bus table exists even if setup was skipped.
const busDb = createDb('bus')
await busDb.query(BUS_SCHEMA).catch((err) => console.error('[realtime] bus schema', err.message))

subscribe((event) => {
  const payload = { type: event.type, data: event.data, at: event.createdAt }
  // One emit to all rooms: a socket in several of them (merchant + outlet) still receives the event once.
  if (event.rooms.length) io.to(event.rooms).emit('event', payload)
})

setInterval(() => void pruneOutbox().catch(() => {}), 60 * 60_000)

const port = env.port('realtime')
server.listen(port, '127.0.0.1', () => console.log(`✓ realtime service listening on http://127.0.0.1:${port}`))
