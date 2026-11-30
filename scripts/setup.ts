/**
 * npm run setup        create databases, run migrations, create the super admin and load demo data
 * npm run reset        drop every database first (wipes all data), then the same as setup
 *
 * Demo data is loaded through the real service APIs, so the services are started for a moment.
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { spawn, type ChildProcess } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import bcrypt from 'bcryptjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const envFile = path.join(ROOT, '.env')

// 1. .env with fresh secrets on first run.
if (!fs.existsSync(envFile)) {
  const example = fs.readFileSync(path.join(ROOT, '.env.example'), 'utf8')
  fs.writeFileSync(
    envFile,
    example
      .replace(/^JWT_SECRET=.*$/m, `JWT_SECRET=${crypto.randomBytes(48).toString('hex')}`)
      .replace(/^INTERNAL_KEY=.*$/m, `INTERNAL_KEY=${crypto.randomBytes(24).toString('hex')}`),
  )
  console.log('• Created .env with new secrets')
}

const common = await import('@rp/common')
const { BUS_SCHEMA, createDb, dropDatabase, ensureDatabase, env, migrate, callService } = common

const DBS = ['identity', 'billing', 'catalog', 'orders', 'print', 'bus'] as const
const reset = process.argv.includes('--reset')

if (reset) {
  for (const name of DBS) await dropDatabase(name)
  fs.rmSync(path.join(env.dataDir, 'uploads'), { recursive: true, force: true })
  console.log('• Dropped all databases')
}
for (const name of DBS) {
  const created = await ensureDatabase(name)
  if (created) console.log(`• Created database rp_${name}`)
}
const bus = createDb('bus')
await bus.query(BUS_SCHEMA)
await bus.close()

const MIGRATION_DIRS: Record<string, string> = { identity: 'services/identity/migrations', billing: 'services/billing/migrations', catalog: 'services/catalog/migrations', orders: 'services/orders/migrations', print: 'services/print-notify/migrations' }
for (const [name, dir] of Object.entries(MIGRATION_DIRS)) {
  const db = createDb(name as never)
  const applied = await migrate(db, path.join(ROOT, dir))
  if (applied.length) console.log(`• ${name}: applied ${applied.join(', ')}`)
  await db.close()
}

// 2. Super admin.
const identity = createDb('identity')
const superEmail = env.str('SEED_SUPERADMIN_EMAIL', 'super@restaurant-pos.test').toLowerCase()
const hasSuper = await identity.maybeOne("SELECT 1 FROM users WHERE role = 'super_admin'")
if (!hasSuper) {
  await identity.query("INSERT INTO users (name, email, password_hash, role) VALUES ('Platform Admin', $1, $2, 'super_admin')", [superEmail, await bcrypt.hash(env.str('SEED_SUPERADMIN_PASSWORD', 'SuperAdmin@2026'), 10)])
  console.log(`• Super admin created: ${superEmail} (password in .env SEED_SUPERADMIN_PASSWORD)`)
}
const hasDemo = await identity.maybeOne("SELECT 1 FROM merchants WHERE slug = 'nasi-kandar-mamu-heritage'")
await identity.close()

if (hasDemo) {
  console.log('✓ Setup complete (demo data already loaded). Run: npm run dev')
  process.exit(0)
}

// 3. Demo data through the services.
console.log('• Starting services to load demo data…')
const children: ChildProcess[] = []
for (const ws of ['@rp/identity', '@rp/billing', '@rp/catalog', '@rp/orders', '@rp/realtime', '@rp/print-notify']) {
  const child = spawn('npm', ['start', '-w', ws], { cwd: ROOT, stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env, LOG_LEVEL: 'error' } })
  child.stderr?.on('data', (d) => process.env.DEBUG_SETUP && process.stderr.write(d))
  children.push(child)
}
const stop = () => children.forEach((c) => c.kill('SIGTERM'))
process.on('exit', stop)

async function waitFor(service: 'identity' | 'billing' | 'catalog' | 'orders' | 'realtime' | 'print') {
  for (let i = 0; i < 120; i++) {
    try {
      const res = await fetch(`${env.serviceUrl(service)}/health`)
      if (res.ok) return
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 500))
  }
  throw new Error(`${service} did not start. Run "npm run dev:services" to see its error.`)
}
for (const s of ['identity', 'billing', 'catalog', 'orders'] as const) await waitFor(s)

async function api<T = any>(service: string, p: string, token: string | null, body?: unknown, method?: string): Promise<T> {
  const res = await fetch(`${env.serviceUrl(service as never)}${p}`, {
    method: method ?? (body === undefined ? 'GET' : 'POST'),
    headers: { ...(token && { authorization: `Bearer ${token}` }), ...(body !== undefined && { 'content-type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const data = (await res.json().catch(() => null)) as any
  if (!res.ok) throw new Error(`${method ?? 'POST'} ${service}${p} → ${res.status} ${data?.error ?? ''}`)
  return data as T
}

try {
  const login = await api('identity', '/auth/login', null, { email: superEmail, password: env.str('SEED_SUPERADMIN_PASSWORD', 'SuperAdmin@2026') })
  const superToken = login.token as string

  // Demo restaurant on Premium (paid), with the Connect and Inventory add-ons.
  const created = await api('identity', '/super/merchants', superToken, {
    restaurantName: 'Nasi Kandar Mamu Heritage',
    ownerName: 'Mamu Owner',
    email: env.str('SEED_OWNER_EMAIL', 'owner@mamu.test'),
    password: env.str('SEED_OWNER_PASSWORD', 'Owner@2026'),
    phone: '+60 12-345 6789',
    address: 'No. 12, Jalan Heritage, 10200 George Town, Penang',
    planCode: 'premium',
    cycle: 'monthly',
    status: 'active',
  })
  const mid = created.merchant.id as string
  await api('billing', `/super/subscriptions/${mid}`, superToken, { addons: [{ code: 'connect', quantity: 1 }, { code: 'inventory', quantity: 1 }] }, 'PATCH')
  await api('billing', `/super/subscriptions/${mid}/payments`, superToken, { method: 'bank_transfer', reference: 'DEMO-0001', notes: 'Demo payment' })
  const owner = (await api('identity', `/super/merchants/${mid}/impersonate`, superToken, {})).token as string

  // Menu from MenuLister's Mamu Heritage list.
  const menu = buildMamuMenu()
  const imported = await callService('catalog', '/internal/import', {
    timeoutMs: 60000,
    body: {
      merchantId: mid,
      categories: menu,
      modifierGroups: [
        { name: 'Spice level', minSelect: 0, maxSelect: 1, modifiers: [{ name: 'Not spicy', priceDelta: 0 }, { name: 'Medium', priceDelta: 0 }, { name: 'Extra spicy', priceDelta: 0 }] },
        { name: 'Add-ons', minSelect: 0, maxSelect: 3, modifiers: [{ name: 'Telur mata (fried egg)', priceDelta: 1.5 }, { name: 'Extra kuah', priceDelta: 0.5 }, { name: 'Papadom', priceDelta: 1 }] },
        { name: 'Ice', minSelect: 1, maxSelect: 1, modifiers: [{ name: 'Panas (hot)', priceDelta: 0 }, { name: 'Ais (iced)', priceDelta: 0.3 }] },
        { name: 'Sugar', minSelect: 0, maxSelect: 1, modifiers: [{ name: 'Kurang manis', priceDelta: 0 }, { name: 'Kosong (no sugar)', priceDelta: 0 }] },
      ],
      appearance: { description: 'Penang-style nasi kandar, roti and mamak favourites since 1985.', accentColor: '#f97316', currency: 'MYR', dishLayout: 'LIST', categoryStyle: 'PILL', kioskHeadline: 'Hungry? Order here 🍛' },
    },
  })
  console.log(`• Demo menu: ${imported.items} dishes`)

  await api('catalog', '/promotions', owner, { title: 'Teh Tarik Tuesday', description: 'Every Tuesday, any roti canai comes with a free teh tarik.', discountLabel: 'FREE TEH', emoji: '🫖' })
  await api('catalog', '/promotions', owner, { title: 'Family set for 4', description: 'Nasi kandar for 4 with ayam goreng and sotong.', discountLabel: '15% OFF', promoCode: 'FAMILY15', emoji: '👨‍👩‍👧‍👦' })

  await api('orders', '/settings', owner, { taxRate: 6, taxLabel: 'SST', taxNumber: 'W10-1808-32000123', serviceChargeRate: 0, timezone: 'Asia/Kuala_Lumpur', qrAutoAccept: false, receiptFooter: 'Terima kasih! Datang lagi 🙏' }, 'PUT')
  await api('orders', '/tables/bulk', owner, { prefix: 'T', from: 1, to: 10, area: 'Main hall', seats: 4 })
  await api('orders', '/tables/bulk', owner, { prefix: 'P', from: 1, to: 4, area: 'Patio', seats: 2 })

  const outlets = await api('identity', '/outlets', owner)
  await api('identity', '/staff', owner, { name: 'Aisyah (Cashier)', role: 'cashier', pin: env.str('SEED_CASHIER_PIN', '1234'), color: '#10b981' })
  await api('identity', '/staff', owner, { name: 'Raju (Kitchen)', role: 'kitchen', pin: env.str('SEED_KITCHEN_PIN', '5678'), color: '#3b82f6' })
  await api('identity', '/staff', owner, { name: 'Daniel (Waiter)', role: 'waiter', pin: '2468', color: '#8b5cf6' })
  await api('identity', '/staff', owner, { name: 'Mei Ling (Manager)', role: 'manager', pin: '9999', email: 'manager@mamu.test', password: env.str('SEED_OWNER_PASSWORD', 'Owner@2026'), color: '#f59e0b' })
  void outlets

  // A second restaurant on the Lite plan to show locked features.
  await api('identity', '/super/merchants', superToken, { restaurantName: 'Kopi Corner', ownerName: 'Kopi Owner', email: 'owner@kopi.test', password: env.str('SEED_OWNER_PASSWORD', 'Owner@2026'), planCode: 'lite', status: 'trial' })

  await api('billing', '/leads', null, { name: 'Sample lead', phone: '+60 11-2222 3333', restaurantName: 'Roti Bakar House', area: 'Kuala Lumpur', planCode: 'standard', message: 'Interested in QR ordering for 12 tables.' })

  console.log('✓ Demo data loaded. Run: npm run dev')
} catch (err) {
  console.error('✗ Loading demo data failed:', (err as Error).message)
  stop()
  process.exit(1)
}
stop()
process.exit(0)

/* ---- MenuLister "Mamu Heritage" list → catalog import (ported from mamu-heritage-menu.ts) ---- */
function buildMamuMenu() {
  type Row = { category: string; name: string; price: string | null }
  const ORDER = ['NASI KANDAR NASI BRIYANI', 'GORENG MAMAK SPECIAL', 'ROTI CANAI', 'TOSAI UTHAPPAM', 'ROTI BAKAR', 'GORENG MELAYU', 'MASAKAN MELAYU', 'JUS BUAH-BUAHAN', 'MINUMAN']
  const EMOJI: Record<string, string> = { 'NASI KANDAR NASI BRIYANI': '🍛', 'GORENG MAMAK SPECIAL': '🍜', 'ROTI CANAI': '🫓', 'TOSAI UTHAPPAM': '🥞', 'ROTI BAKAR': '🍞', 'GORENG MELAYU': '🍳', 'MASAKAN MELAYU': '🍲', 'JUS BUAH-BUAHAN': '🧃', MINUMAN: '🧋' }
  const rows = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/data/mamu-heritage-menu.json'), 'utf8')) as Row[]
  const tidy = (s: string) => s.replace(/\s+/g, ' ').trim()
  const title = (s: string) => tidy(s.replace(/^#+/, ''))
  const pretty = (s: string) => s.toLowerCase().replace(/(^|[\s(/-])([a-z])/g, (_m, p: string, c: string) => p + c.toUpperCase())
  const joined: Row[] = []
  for (const row of rows) {
    const prev = joined[joined.length - 1]
    if (prev && /^\d+ Masak\b/i.test(tidy(row.name)) && prev.category === row.category && prev.price === row.price && /\s\d+$/.test(tidy(prev.name))) {
      prev.name = `${tidy(prev.name)}/${tidy(row.name)}`
      continue
    }
    joined.push({ ...row })
  }
  const cats = new Map<string, any[]>()
  const seen = new Set<string>()
  for (const r of joined) {
    const cat = title(r.category)
    if (!cats.has(cat)) cats.set(cat, [])
    if (!r.price?.trim()) continue
    const name = tidy(r.name)
    const key = `${cat}:${name.toLowerCase()}`
    if (seen.has(key)) continue
    seen.add(key)
    const v = r.price.trim()
    let m: RegExpMatchArray | null
    let price = 0
    let priceMax: number | null = null
    let priceUnit = 'ITEM'
    if ((m = v.match(/^(\d+(?:\.\d+)?)$/))) price = Number(m[1])
    else if ((m = v.match(/^(\d+(?:\.\d+)?)\s*\/\s*(set|pcs)$/i))) { price = Number(m[1]); priceUnit = m[2].toLowerCase() === 'set' ? 'SET' : 'PIECE' }
    else if ((m = v.match(/^(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)$/))) { price = Number(m[1]); priceMax = Number(m[2]) }
    else continue
    const drink = cat === 'MINUMAN' || cat === 'JUS BUAH-BUAHAN'
    const lower = name.toLowerCase()
    const list = cats.get(cat)!
    list.push({
      name: pretty(name),
      price,
      priceMax,
      priceUnit,
      cost: Math.round(price * 0.38 * 100) / 100,
      station: drink ? 'bar' : 'kitchen',
      isSpicy: /cili|sambal|tomyam|pedas|masak merah|kari|curry/i.test(lower),
      isVegetarian: /sayur|veg|dal|kosong|bawang|cheese/i.test(lower) && !/ayam|daging|ikan|udang|sotong|kambing|telur/i.test(lower),
      isPopular: list.length < 2 && !drink,
      isChefSpecial: cat === 'GORENG MAMAK SPECIAL' && list.length === 2,
      modifierGroups: drink ? (/teh|kopi|milo|nescafe|horlicks|limau|sirap/i.test(lower) ? ['Ice', 'Sugar'] : []) : /goreng|mee|nasi/i.test(lower) ? ['Spice level', 'Add-ons'] : [],
    })
  }
  const rank = (n: string) => { const i = ORDER.indexOf(n); return i === -1 ? ORDER.length : i }
  return [...cats].filter(([, items]) => items.length).sort(([a], [b]) => rank(a) - rank(b)).map(([name, items]) => ({ name: pretty(name), emoji: EMOJI[name] ?? '🍽️', items }))
}
