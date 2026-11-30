/**
 * Builds the manuals as HTML and PDF (headless Chrome).      npm run docs:pdf
 *   docs/Smart-POS-Cloud-Manual.pdf      connection guide, user manual, architecture, flow charts, API, sockets, deployment
 *   docs/Smart-POS-Standalone-Setup.pdf  running the whole system on one in-restaurant server and connecting devices
 *   docs/diagrams/*.svg                  the diagrams on their own
 */
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import * as D from './docs/diagrams'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const OUT = path.join(ROOT, 'docs')
fs.mkdirSync(path.join(OUT, 'diagrams'), { recursive: true })

const today = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const code = (s: string) => `<pre><code>${esc(s.replace(/^\n/, '').replace(/\n\s*$/, ''))}</code></pre>`
const table = (head: string[], rows: (string | number)[][]) => `<table><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`
const note = (s: string, kind: 'tip' | 'warn' | 'info' = 'info') => `<div class="note ${kind}"><b>${kind === 'tip' ? 'Tip' : kind === 'warn' ? 'Important' : 'Note'}:</b> ${s}</div>`
const fig = (svg: string, caption: string) => `<figure>${svg}<figcaption>${caption}</figcaption></figure>`
const steps = (items: string[]) => `<ol class="steps">${items.map((i) => `<li>${i}</li>`).join('')}</ol>`
const ul = (items: string[]) => `<ul>${items.map((i) => `<li>${i}</li>`).join('')}</ul>`

const diagrams = { architecture: D.architecture(), requestPath: D.requestPath(), qrFlow: D.qrFlow(), posFlow: D.posFlow(), pairingFlow: D.pairingFlow(), kioskFlow: D.kioskFlow(), planFlow: D.planFlow() }
for (const [name, svg] of Object.entries(diagrams)) fs.writeFileSync(path.join(OUT, 'diagrams', `${name}.svg`), svg)

const CSS = `
@page { size: A4; margin: 16mm 15mm 18mm; }
* { box-sizing: border-box; }
body { font-family: -apple-system, "Segoe UI", Helvetica, Arial, sans-serif; color: #1c1917; font-size: 10.5pt; line-height: 1.55; margin: 0; }
h1 { font-size: 22pt; margin: 0 0 6pt; letter-spacing: -.02em; color: #1c1917; page-break-before: always; padding-top: 4pt; border-bottom: 3px solid #f97316; padding-bottom: 6pt; }
h1.first { page-break-before: avoid; }
h2 { font-size: 14pt; margin: 18pt 0 6pt; color: #9a3412; page-break-after: avoid; }
h3 { font-size: 11.5pt; margin: 12pt 0 4pt; page-break-after: avoid; }
p { margin: 4pt 0 8pt; }
a { color: #c2410c; text-decoration: none; }
code { font-family: "SF Mono", Menlo, Consolas, monospace; font-size: 8.8pt; background: #f5f2ee; padding: 1px 4px; border-radius: 4px; }
pre { background: #1c1917; color: #f5f5f4; padding: 9pt 11pt; border-radius: 8px; font-size: 8.6pt; line-height: 1.45; white-space: pre-wrap; word-break: break-word; page-break-inside: avoid; }
pre code { background: none; color: inherit; padding: 0; }
table { width: 100%; border-collapse: collapse; margin: 6pt 0 12pt; font-size: 9pt; page-break-inside: auto; }
th { background: #fff1e6; color: #7c2d12; text-align: left; padding: 5pt 6pt; border-bottom: 2px solid #f97316; }
td { padding: 4.5pt 6pt; border-bottom: 1px solid #ece4da; vertical-align: top; }
tr { page-break-inside: avoid; }
figure { margin: 10pt 0 14pt; page-break-inside: avoid; }
figure svg { border: 1px solid #ece4da; border-radius: 10px; }
figcaption { font-size: 9pt; color: #78716c; text-align: center; margin-top: 4pt; }
.note { border-left: 4px solid #2563eb; background: #eef4ff; padding: 7pt 10pt; border-radius: 6px; margin: 8pt 0 12pt; page-break-inside: avoid; }
.note.tip { border-color: #16a34a; background: #ecfaf1; }
.note.warn { border-color: #f97316; background: #fff4ea; }
ol.steps { counter-reset: s; list-style: none; padding-left: 0; }
ol.steps li { counter-increment: s; position: relative; padding-left: 26pt; margin: 4pt 0; }
ol.steps li::before { content: counter(s); position: absolute; left: 0; top: 0; width: 17pt; height: 17pt; border-radius: 50%; background: #f97316; color: #fff; font-weight: 700; font-size: 8.5pt; display: grid; place-items: center; }
.cover { height: 255mm; display: flex; flex-direction: column; justify-content: space-between; padding: 18mm 4mm 8mm; background: radial-gradient(circle at 85% 10%, #ffedd5 0, transparent 45%), radial-gradient(circle at 0 100%, #ede9fe 0, transparent 40%); border-radius: 18px; }
.cover .logo { display: inline-grid; place-items: center; width: 54pt; height: 54pt; border-radius: 14pt; background: linear-gradient(135deg, #fb923c, #ea580c); color: #fff; font-weight: 800; font-size: 26pt; }
.cover h1 { border: 0; font-size: 34pt; page-break-before: avoid; margin-top: 18pt; }
.cover .sub { font-size: 14pt; color: #57534e; max-width: 140mm; }
.cover .meta { font-size: 10pt; color: #78716c; }
.toc { columns: 2; column-gap: 12mm; font-size: 10pt; }
.toc a { display: block; padding: 2pt 0; color: #1c1917; }
.toc .n { color: #f97316; font-weight: 700; display: inline-block; width: 18pt; }
.grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 8pt 14pt; }
.card { border: 1px solid #ece4da; border-radius: 10px; padding: 8pt 10pt; page-break-inside: avoid; }
.card b { color: #9a3412; }
.small { font-size: 8.8pt; color: #57534e; }
.badge { display: inline-block; padding: 0 6pt; border-radius: 99px; background: #fff1e6; color: #9a3412; font-size: 8pt; font-weight: 700; }
.method { display: inline-block; min-width: 40pt; font-weight: 800; font-size: 8pt; }
.GET { color: #2563eb; } .POST { color: #16a34a; } .PUT, .PATCH { color: #d97706; } .DELETE { color: #dc2626; }
`

function page(title: string, body: string) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${CSS}</style></head><body>${body}</body></html>`
}

function cover(title: string, sub: string, kind: string) {
  return `<section class="cover"><div><span class="logo">S</span><h1 class="first">${title}</h1><p class="sub">${sub}</p></div>
  <div class="meta"><b>Smart POS Cloud</b> — ${kind}<br>Version 1.0 · ${today}<br>Repository: github.com/JainulFirdavus/SmartPOS</div></section>`
}

function toc(chapters: [string, string][]) {
  return `<h1 id="contents">Contents</h1><div class="toc">${chapters.map(([id, t], i) => `<a href="#${id}"><span class="n">${i + 1}</span>${t}</a>`).join('')}</div>`
}

/* ===================================================================== MANUAL ===================================================================== */

const spec = JSON.parse(fs.readFileSync(path.join(OUT, 'openapi.json'), 'utf8'))
function apiTables() {
  const byTag = new Map<string, [string, string, string, string][]>()
  for (const [p, ops] of Object.entries<any>(spec.paths)) {
    for (const [m, op] of Object.entries<any>(ops)) {
      const tag = op.tags?.[0] ?? 'Other'
      const who = (op.description ?? '').replace('**Who can call:** ', '')
      const list = byTag.get(tag) ?? []
      list.push([m.toUpperCase(), p, op.summary, who])
      byTag.set(tag, list)
    }
  }
  return [...byTag].map(([tag, rows]) => `<h3>${tag} <span class="badge">${rows.length} endpoints</span></h3>` + table(['Method', 'Path', 'What it does', 'Who can call'], rows.map(([m, p, s, w]) => [`<span class="method ${m}">${m}</span>`, `<code>${esc(p)}</code>`, esc(s), `<span class="small">${esc(w)}</span>`]))).join('')
}

const manualChapters: [string, string][] = [
  ['overview', 'What Smart POS Cloud is'],
  ['architecture', 'Architecture'],
  ['flows', 'Flow charts'],
  ['connect', 'Connection guide'],
  ['super', 'User manual — Super Admin'],
  ['admin', 'User manual — Restaurant Admin'],
  ['pos', 'User manual — POS & Mobile POS'],
  ['screens', 'User manual — Kitchen, Order display, Kiosk, Customer display'],
  ['guest', 'User manual — Guests (QR menu)'],
  ['api', 'API reference (Swagger)'],
  ['realtime', 'Real-time events & socket test'],
  ['deploy', 'Deployment process'],
  ['testing', 'Testing'],
  ['trouble', 'Troubleshooting'],
]

const manual = page('Smart POS Cloud — Connection & User Manual', `
${cover('Connection &amp; User Manual', 'Everything to install, connect and run Smart POS Cloud: architecture, flow charts, every portal step by step, the API (Swagger), real-time events and deployment.', 'Complete manual')}
${toc(manualChapters)}

<h1 id="overview">1. What Smart POS Cloud is</h1>
<p>Smart POS Cloud is one web application for restaurants. It combines the original <b>POS</b> app and the <b>MenuLister</b> QR menu into a multi-restaurant system (SaaS) with plans, like FeedMe. Every part runs in a browser, so any phone, tablet, PC or TV can be a station.</p>
${table(['Part', 'Who uses it', 'Address'], [
  ['Website & pricing', 'Visitors, new restaurants', '<code>/</code>, <code>/pricing</code>, <code>/signup</code>'],
  ['Super Admin portal', 'You (the platform owner)', '<code>/super</code>'],
  ['Restaurant Admin portal', 'Restaurant owners and managers', '<code>/admin</code>'],
  ['POS &amp; Mobile POS', 'Cashiers and waiters', '<code>/pos</code> (paired device + staff PIN)'],
  ['Kitchen display (KDS)', 'Kitchen', '<code>/kds</code>'],
  ['Order display (ODS)', 'Pickup counter screen for guests', '<code>/ods</code>'],
  ['Self-ordering kiosk', 'Guests at the restaurant', '<code>/kiosk</code>'],
  ['Customer display', 'Guest-facing screen next to the POS', '<code>/pos/display</code>'],
  ['QR menu &amp; ordering', 'Guests on their phones', '<code>/table/&lt;code&gt;</code>, <code>/menu/&lt;restaurant&gt;</code>, <code>/order/&lt;code&gt;</code>'],
])}
<h2>Plans</h2>
<p>Plans are enforced by the server. A feature that is not in a restaurant's plan is locked in the screens and refused by the API (HTTP 402, code <code>plan_required</code>). The Super Admin can change prices, features and limits at any time.</p>
${table(['', 'Lite', 'Standard', 'Premium'], [
  ['POS, menu, tables, invoices, offline payments, reports, digital QR menu', '✓', '✓', '✓'],
  ['QR ordering, online payments*, Excel export, mobile POS, customer display', '—', '✓', '✓'],
  ['Kiosk, kitchen display, order display, multi-outlet, advanced reports, delivery*', '—', '—', '✓'],
  ['POS terminals / kiosks / KDS screens (default limits)', '1 / 0 / 0', '3 / 0 / 1', 'unlimited / 2 / unlimited'],
])}
<p class="small">* Need an outside provider account; not connected yet. Add-ons: Connect (customers, loyalty, feedback), Inventory, extra terminal, extra kiosk, extra outlet.</p>

<h1 id="architecture">2. Architecture</h1>
<p>The system is a set of <b>microservices</b> behind one <b>API gateway</b>. Each service owns its own PostgreSQL database and talks to the others over HTTP with a shared internal key. Changes are published as events on a Postgres-based bus. The realtime service pushes those events to every screen.</p>
${fig(diagrams.architecture, 'Figure 1 — Components, ports and databases')}
${table(['Component', 'Port', 'Database', 'Responsibility'], [
  ['Web app (Next.js)', '3100', '—', 'All portals and screens; server-renders the guest QR menu; forwards <code>/api/*</code> to the gateway'],
  ['API gateway', '8080', '—', 'Single entry for browsers and devices; rate limits; blocks <code>/internal</code>; websocket proxy; Swagger UI at <code>/api/docs</code>'],
  ['identity', '4001', 'rp_identity', 'Restaurants, outlets, users and roles, PIN sign-in, devices and pairing, support sessions, audit log'],
  ['billing', '4002', 'rp_billing', 'Plans, add-ons, subscriptions and trials, entitlements, payments, change requests, leads, renewal reminders'],
  ['catalog', '4003', 'rp_catalog', 'Menu, dishes, options, promotions, images, stock, QR menu appearance'],
  ['orders', '4004', 'rp_orders', 'Settings, tables and QR codes, orders, bills, payments, invoices, KDS/ODS, shifts, drawer, reports, loyalty'],
  ['realtime', '4005', '—', 'socket.io rooms; relays bus events; POS ↔ customer display mirroring'],
  ['print-notify', '4006', 'rp_print', 'Network ESC/POS printing, kitchen tickets, daily report email'],
  ['Event bus', '—', 'rp_bus', 'Outbox table + Postgres LISTEN/NOTIFY between services'],
])}
<h2>How a request travels</h2>
${fig(diagrams.requestPath, 'Figure 2 — A bill payment from the POS to every other screen')}
<h2>Security model</h2>
${ul([
  '<b>JWT tokens</b> signed with <code>JWT_SECRET</code>. Kinds: user (email/password), device (pairing code, 10 years, revocable), staff (PIN on a device, 14 hours), support (super admin "log in as", 2 hours).',
  '<b>Every query is scoped</b> to the caller\'s restaurant (<code>merchant_id</code>); one restaurant never sees another\'s data.',
  '<b>Roles:</b> owner, manager, cashier, waiter, kitchen, super admin. Waiters cannot take payments or void; only managers void invoices or cancel bills with orders.',
  '<b>Internal endpoints</b> (<code>/internal/*</code>) need <code>INTERNAL_KEY</code> and are never exposed by the gateway.',
  '<b>Rate limits</b> on sign-in, PIN, pairing and guest ordering (20 per minute per address and route).',
  '<b>Audit log</b> records sign-ins, voids, cancellations, staff and device changes, plan changes and support sessions.',
])}

<h1 id="flows">3. Flow charts</h1>
${fig(diagrams.qrFlow, 'Figure 3 — QR table ordering')}
${fig(diagrams.posFlow, 'Figure 4 — POS order and payment')}
${fig(diagrams.pairingFlow, 'Figure 5 — Pairing a device and signing in')}
${fig(diagrams.kioskFlow, 'Figure 6 — Self-ordering kiosk')}
${fig(diagrams.planFlow, 'Figure 7 — Plans, entitlements and upgrades')}

<h1 id="connect">4. Connection guide</h1>
<h2>4.1 Addresses and ports</h2>
${table(['What', 'Address', 'Notes'], [
  ['Web app (all portals)', '<code>http://&lt;server&gt;:3100</code>', 'Use the server\'s Wi-Fi IP from phones and tablets, e.g. <code>http://192.168.1.20:3100</code>'],
  ['API gateway', '<code>http://&lt;server&gt;:8080/api</code>', 'Only needed for integrations; the web app reaches it for you'],
  ['Swagger UI', '<code>http://&lt;server&gt;:8080/api/docs</code>', 'Try every endpoint in the browser'],
  ['Health', '<code>http://&lt;server&gt;:8080/api/health</code>', 'Status of every service'],
  ['Real-time', '<code>ws://&lt;server&gt;:8080/socket.io</code>', 'Screens connect automatically'],
  ['PostgreSQL', '<code>localhost:5432</code>', 'Databases rp_identity, rp_billing, rp_catalog, rp_orders, rp_print, rp_bus'],
])}
<h2>4.2 Database configuration (<code>.env</code>)</h2>
${code(`
PG_BASE_URL=postgresql://localhost:5432          # each service adds its database name
# Optional per service, e.g. a managed database for orders:
# ORDERS_DATABASE_URL=postgresql://user:pass@db.example.com:5432/rp_orders
JWT_SECRET=<long random>        INTERNAL_KEY=<long random>      # created by npm run setup
PUBLIC_WEB_URL=http://192.168.1.20:3100                         # used in QR links and emails
GATEWAY_PORT=8080  WEB_PORT=3100  DATA_DIR=./data
MAIL_HOST=  MAIL_PORT=587  MAIL_USER=  MAIL_PASSWORD=  MAIL_FROM=
`)}
${note('The new system does not read the old MenuLister database (<code>restaurant_menu</code>). The demo menu was imported from MenuLister\'s menu file during setup.', 'info')}
<h2>4.3 Connecting each kind of device</h2>
${steps([
  '<b>Owner / manager:</b> open <code>/login</code> and sign in with email and password. Super admins land in <code>/super</code>, restaurant owners in <code>/admin</code>.',
  '<b>Create a pairing code:</b> Admin → <b>Devices</b> → <b>Add device</b>, choose POS, Mobile POS, Kiosk, Kitchen display, Order display or Customer display, pick the outlet. A 6-digit code is shown for 15 minutes.',
  '<b>Pair the screen:</b> on the device open <code>http://&lt;server&gt;:3100/pair</code> and type the code. The screen opens its app (<code>/pos</code>, <code>/kiosk</code>, <code>/kds</code>, <code>/ods</code> or <code>/pos/display</code>) and stays paired.',
  '<b>Staff sign-in (POS):</b> staff type their 4–6 digit PIN (Admin → Staff &amp; roles). <b>Lock</b> returns to the PIN pad for the next person.',
  '<b>Customer display:</b> on the POS open the ⋮ menu to see its <i>display code</i>; type it once on the customer display.',
  '<b>Remove a device:</b> Admin → Devices → delete. The screen is signed out at once.',
])}
<h2>4.4 Printers and cash drawer</h2>
${table(['Mode', 'Use it for', 'How to connect'], [
  ['Print dialog', 'Any device, any printer', 'Settings → Receipts &amp; printers → Print dialog. 58/80 mm receipt layout.'],
  ['Network (IP:9100)', 'Counter and kitchen printers on the LAN', 'Give the printer a fixed IP, enter it in Settings, press <b>Send test page</b>. Printing is done by the print service, so the server must be on the same network.'],
  ['Bluetooth', 'Mobile POS printing at the table', 'Chrome on Android or desktop: POS ⋮ → Bluetooth, pick the printer. Needs HTTPS (or localhost).'],
  ['USB', 'Printer plugged into the POS PC', 'Chrome or Edge: POS ⋮ → USB, choose the printer. Needs HTTPS (or localhost).'],
  ['Cash drawer', 'Cash payments', 'Plug the drawer into the printer\'s RJ11 (DK) port; choose pin 2 or 5 in Settings. Opens on cash payments; "no sale" opens are logged.'],
])}
<h2>4.5 QR codes for tables</h2>
${steps([
  'Open the admin with the server\'s <b>Wi-Fi IP</b> (not <code>localhost</code>) so the QR codes contain an address phones can reach.',
  'Admin → <b>Tables &amp; QR codes</b> → <b>Add many</b> (e.g. T1–T10) → <b>Print all QR codes</b>. Stick one on each table.',
  'Guests scan with the phone camera: <code>/table/&lt;code&gt;</code> opens the menu for that table. A new code can be issued per table (old prints stop working).',
  'Admin → <b>QR menu</b> has a general QR (menu without a table) for windows, counters and flyers.',
])}

<h1 id="super">5. User manual — Super Admin</h1>
<p>Sign in at <code>/login</code> with a super admin account. The console is dark Aurora by default; change it in <b>Settings → Appearance</b> or with the Light/Dark/Auto switch in the sidebar.</p>
${table(['Page', 'What you do there'], [
  ['Overview', 'MRR/ARR, restaurants on trial and paying, devices online, revenue chart, items needing attention, service health.'],
  ['Restaurants', 'Search and filter restaurants. <b>+ Restaurant</b> creates the account, outlet, owner and subscription. <b>Log in as</b> opens their admin portal as support (full access, plan limits bypassed, 2 hours).'],
  ['Restaurant detail', 'Subscription &amp; features editor (plan, cycle, status, dates, grace days, custom price, add-ons, per-feature on/off, limit overrides), <b>Record payment</b> (extends the paid period), users (reset password, deactivate), devices, outlets, activity and internal notes. <b>Suspend</b> pauses every screen of the restaurant.'],
  ['Billing &amp; requests', 'Plan change requests (apply or decline), recorded payments, demo leads from the pricing page.'],
  ['Plans &amp; features', 'Edit prices, taglines, "Most popular", the feature matrix and limits of every plan; create plans and add-ons. The pricing page updates immediately.'],
  ['Super admins / devices / audit / health', 'Platform users, all paired devices with last seen, the platform audit log, and the health of every microservice.'],
  ['Settings', 'Console appearance (Aurora/Classic, light/dark/auto, accent colour) and your password.'],
])}

<h1 id="admin">6. User manual — Restaurant Admin</h1>
<p>Owners and managers sign in at <code>/login</code>. The top banner shows the trial days left or a renewal warning. Locked menu items (🔒) need a higher plan or an add-on.</p>
${table(['Page', 'What you do there'], [
  ['Dashboard', 'Today\'s sales, average bill, orders, waiting orders and open bills; sales by hour; top dishes; latest orders; payment mix; setup checklist for new restaurants.'],
  ['Live orders', 'Board of today\'s orders by stage (Waiting, In the kitchen, Ready, Done) with Accept / Reject / Start / Ready / Served buttons. New QR and kiosk orders ring.'],
  ['Menu &amp; dishes', 'Categories (order, icon, photo, hide) and dishes: price or price range, unit, discount, photo, tags, labels (popular, chef special, spicy, vegetarian), channels (POS / QR / Kiosk), kitchen station, stock, options, cost and SKU. Toggle <b>Available</b> to mark sold out.'],
  ['Options &amp; add-ons', 'Option groups such as Spice level (pick one, required) or Add-ons (up to 3, with prices). Link them to dishes in the dish editor.'],
  ['QR menu', 'Your guest menu as guests see it, with a general QR code to print.'],
  ['QR menu design', 'MenuLister appearance: name, welcome text, logo, cover and background images, Classic or Aurora theme, layout (list, grid, compact), category bar position and style, text and photo size, "Popular" cards, brand colour, kiosk headline and photo — with a live phone preview.'],
  ['Promotions', 'Offers with a big label, emoji/colour or photo, promo code and dates. Switches: on QR menu, on kiosk, on customer display.'],
  ['Tables &amp; QR codes', 'Tables by area with live status, seats, RFID card link; add many at once; print all QR codes; download one QR; issue a new code.'],
  ['Devices', 'Pair POS, mobile POS, kiosks, kitchen and order displays, customer displays; see usage against plan limits; rename, switch off or remove.'],
  ['Invoices', 'Paid bills with the receipt; print; managers can <b>Void</b> with a reason (kept in the activity log; loyalty points are reversed).'],
  ['Cash drawer &amp; shifts', 'Every drawer open with who and why (cash sale, no sale, test), by cashier and by hour/day; shift history with float, expected cash, counted cash and the difference.'],
  ['Reports', 'Net sales, average bill, gross profit, tax; trend, payment methods, top dishes, busiest hours; advanced reports (channels, staff, kitchen speed) on Premium; export invoices, item sales and daily summary to CSV or Excel.'],
  ['Customers &amp; loyalty', 'Connect add-on: customers from QR orders and the POS, visits, spend and points; guest feedback with ratings.'],
  ['Inventory', 'Inventory add-on: stock list, low-stock warnings, add/remove/set stock. Dishes sell out automatically at zero.'],
  ['Staff &amp; roles', 'Add staff with a POS PIN; managers and owners also get an email and password for this portal. Choose role, outlet and colour.'],
  ['Outlets', 'Branches of the restaurant (Premium for more than one).'],
  ['Settings', 'Business (company, logo, receipt header) · Appearance (admin and POS look) · Tax &amp; payments (SST, service charge, 5-sen cash rounding, payment methods, DuitNow QR image, loyalty) · Receipts &amp; printers · POS screen (product view and size, category menu position and size, order panel width) · Kitchen display (ticket colours) · QR &amp; kiosk options · Daily report email.'],
  ['Plan &amp; billing', 'Current plan, limits and features; switch plan or add add-ons (instant during the trial, otherwise a request); payment history.'],
  ['Activity log', 'Sign-ins, voids, cancelled bills, staff/device changes and plan changes.'],
])}

<h1 id="pos">7. User manual — POS &amp; Mobile POS</h1>
<h2>Taking a dine-in order</h2>
${steps([
  'Enter your PIN. Choose <b>Dine-in</b> at the top.',
  'Tap <b>Tables</b> and pick a free table (or tap the table\'s RFID card on the reader).',
  'Tap dishes. Dishes with "options" ask for choices (e.g. Ice: Panas / Ais). Use <b>Custom</b> for an open-price item.',
  'Tap <b>Kitchen</b>. The round goes to the kitchen display and kitchen printer; the table shows as occupied.',
  'Later rounds: open the table again, add dishes, tap <b>Kitchen</b>. QR orders from the same table join the same bill when accepted.',
])}
<h2>Taking payment</h2>
${steps([
  'Open the table (or bill) and tap <b>Pay</b>. Add a discount with <b>%</b> if needed.',
  'Choose <b>Cash</b> (keypad and quick amounts; change is calculated; cash totals round to 5 sen), <b>Card</b> (charge on the terminal, then confirm) or <b>DuitNow QR</b> (your QR shows on screen and on the customer display).',
  'With the Connect add-on, type the guest\'s phone number to give loyalty points.',
  'The receipt opens; print it (print dialog, network, Bluetooth or USB). The cash drawer opens for cash payments.',
])}
<h2>Takeaway at the counter</h2>
<p>Choose <b>Takeaway</b>, tap dishes, tap <b>Pay</b>: the order and invoice are created in one step and the kitchen gets the ticket.</p>
<h2>Waiting QR and kiosk orders</h2>
<p>The <b>Orders</b> button turns orange and rings when guests order. Open it, read the items and notes, then <b>Accept</b> (sends to the kitchen and adds to the table bill) or <b>Reject</b>. Waiter calls and bill requests appear as a yellow bar at the top.</p>
<h2>Bill actions (⋮ next to the bill)</h2>
${table(['Action', 'What it does'], [
  ['Merge', 'Combine another table\'s bill into this one (tables joined).'],
  ['Move table', 'Move the whole bill to a free table.'],
  ['Split', 'Move chosen quantities to a new bill; each bill is paid on its own.'],
  ['Cancel', 'Cancel the bill. Cashiers can cancel empty bills; managers can cancel bills with orders (stock returned, logged).'],
  ['Remove one (−)', 'Void one unit of a sent item (not for waiters).'],
])}
<h2>Register menu (⋮ top right)</h2>
${ul(['<b>Open shift</b> with the cash float; <b>Close shift</b> with a cash count — the POS shows expected cash and the difference.', '<b>Open cash drawer (no sale)</b> — logged with your name.', '<b>Receipt printer on this device</b> — print dialog, network, Bluetooth or USB.', '<b>Customer display code</b>, <b>Refresh</b>, <b>Switch staff (lock)</b>.'])}
<h2>Mobile POS</h2>
<p>Pair a phone as <b>Mobile POS</b>. The same screen adapts: categories become chips, the cart opens from the orange bar at the bottom. Connect a Bluetooth thermal printer from ⋮ to print at the table.</p>

<h1 id="screens">8. User manual — Kitchen, Order display, Kiosk, Customer display</h1>
<h2>Kitchen display (/kds)</h2>
${ul(['Tickets appear with a sound when orders are accepted. Filter by station (kitchen, bar, grill, dessert) at the top.', 'Ticket colour shows order type or channel (set in Settings → Kitchen display). Timers turn amber after 10 and red after 20 minutes.', 'Tap a line to tick it done; when every line is done the order becomes <b>Ready</b>. Or tap <b>Ready</b>. <b>Recall</b> brings a ready order back.', 'Guests following the order see "Ready" immediately.'])}
<h2>Order display (/ods)</h2>
<p>A pickup screen with <b>Preparing</b> and <b>Ready — please collect</b> numbers. A newly ready number flashes full-screen with a chime.</p>
<h2>Self-ordering kiosk (/kiosk)</h2>
${ul(['Welcome screen with the restaurant photo, headline and a rotating <b>Today\'s offer</b>.', 'Guest chooses Eat here or Take away, browses big photo tiles and the <b>Today\'s offers</b> row, chooses options and quantity, reviews and types a name.', 'Place order → a big queue number (K012). Depending on settings the guest pays at the counter (staff accept the order on the POS) or it goes straight to the kitchen.', 'After 90 seconds without a touch the kiosk resets. Use the full-screen button on the welcome screen.'])}
<h2>Customer display (/pos/display)</h2>
<p>Shows the cart and totals as the cashier rings up, the DuitNow QR with the amount during QR payment, "Thank you" with the change after payment, and promotions with the scrolling message between orders.</p>

<h1 id="guest">9. User manual — Guests (QR menu)</h1>
${steps([
  'Scan the QR code on the table with the phone camera. No app is needed.',
  'Browse categories, search, read offers. Tap a dish for details, choose options, add a note and quantity.',
  'Tap the bar at the bottom to review the order, choose Eat here or Take away, enter a name (and phone for points), tap <b>Place order</b>.',
  'The order page shows live progress: Sent → Confirmed → Cooking → Ready. Use <b>Order more</b>, <b>Ask for the bill</b> or <b>Call waiter</b>.',
  'After the meal, rate it with stars and a comment.',
])}

<h1 id="api">10. API reference (Swagger)</h1>
<p>Open <code>http://&lt;server&gt;:8080/api/docs</code> for the interactive Swagger UI. Press <b>Authorize</b>, paste a token, and use <b>Try it out</b> on any endpoint. The OpenAPI 3.1 file is <code>docs/openapi.json</code> (regenerate with <code>npm run docs:api</code>).</p>
<h2>Getting a token</h2>
${code(`
# Owner / manager / super admin
curl -X POST http://localhost:8080/api/identity/auth/login \\
  -H 'content-type: application/json' -d '{"email":"owner@mamu.test","password":"<password>"}'

# Pair a device with a code from Admin → Devices, then sign a cashier in with a PIN
curl -X POST http://localhost:8080/api/identity/devices/pair -H 'content-type: application/json' -d '{"code":"839602"}'
curl -X POST http://localhost:8080/api/identity/auth/pin -H "authorization: Bearer $DEVICE" \\
  -H 'content-type: application/json' -d '{"pin":"1234"}'

# Use it
curl http://localhost:8080/api/orders/pos/bootstrap -H "authorization: Bearer $STAFF"
`)}
<h2>Example: guest QR order</h2>
${code(`
curl -X POST http://localhost:8080/api/orders/public/tables/<tableCode>/orders \\
  -H 'content-type: application/json' \\
  -d '{"lines":[{"itemId":"<dish id>","qty":2,"modifierIds":[]}],"customerName":"Siti","note":"Extra kuah"}'
# → {"number":"Q003","trackingToken":"pWjkb4WV-0kvG6XH","status":"pending"}
`)}
<h2>Errors</h2>
${table(['HTTP', 'code', 'Meaning'], [['400', 'validation / bad_request', 'Input is wrong; <code>error</code> says which field'], ['401', 'unauthorized', 'Missing or expired token'], ['402', 'plan_required', 'The restaurant\'s plan does not include the feature or limit'], ['403', 'forbidden', 'Role or device type not allowed'], ['404', 'not_found', 'Unknown id or not in your restaurant'], ['409', 'conflict', 'Changed meanwhile (bill version), already exists, sold out'], ['503', 'service_unavailable', 'A service is starting or down']])}
<h2>All endpoints</h2>
${apiTables()}

<h1 id="realtime">11. Real-time events &amp; socket test</h1>
<p>Screens connect with socket.io to <code>ws://&lt;server&gt;:8080/socket.io</code>, sending their token in <code>auth.token</code>. The server puts each socket into rooms and emits <code>event</code> messages <code>{ type, data, at }</code>.</p>
${table(['Room', 'Who joins', 'How'], [['m:&lt;restaurant&gt;', 'Owners, managers, staff, devices', 'Automatically from the token'], ['o:&lt;outlet&gt;', 'Devices and staff signed in on a device', 'Automatically from the token'], ['super', 'Super admins', 'Automatically'], ['track:&lt;order code&gt;', 'Guest order page', '<code>emit("watch", { track })</code>'], ['menu:&lt;slug&gt;', 'Guest menu', '<code>emit("watch", { menu })</code>'], ['display:&lt;restaurant&gt;:&lt;code&gt;', 'POS + its customer display', '<code>emit("display:join", { code })</code>']])}
${table(['Event', 'Sent when'], [
  ['order.created / order.accepted / order.rejected / order.updated / order.ready / order.cancelled', 'Orders change (any channel)'],
  ['bill.changed', 'A bill gets a round, is paid, merged, split, moved or cancelled'],
  ['invoice.created / invoice.voided', 'Payment taken / invoice voided'],
  ['table.call', 'Guest calls a waiter or asks for the bill'],
  ['menu.changed', 'Dish, category, option, promotion or appearance changed'],
  ['settings.changed / tables.changed / shift.changed / device.changed', 'Admin changes'],
  ['subscription.changed / plans.changed / merchant.changed', 'Billing or account changes (also clears entitlement caches)'],
  ['merchant.created / lead.created / billing.request', 'Super admin notifications'],
  ['cart:update · display:message · sale:complete · display:request', 'POS ↔ customer display relay (not bus events)'],
])}
<h2>Minimal client</h2>
${code(`
import { io } from 'socket.io-client'
const socket = io('http://192.168.1.20:8080', { path: '/socket.io', auth: { token: STAFF_TOKEN } })
socket.on('event', (e) => { if (e.type === 'order.created') console.log('New order', e.data.order.number) })
// Guests: io(url, { path: '/socket.io' }).emit('watch', { track: trackingToken })
`)}
<h2>Socket test</h2>
<p><code>npm run test:socket</code> opens an owner, a POS, a guest and a customer display socket, triggers real actions and checks each event arrives exactly once:</p>
${code(`
  ✓ all four sockets connect through the gateway
  ✓ guest QR order reaches owner and POS once each (order.created)
  ✓ accepting and bumping the order updates the guest phone (order.accepted → order.ready)
  ✓ bill changes reach the POS (bill.changed)
  ✓ guest "call waiter" reaches the POS (table.call)
  ✓ menu edits reach the guest menu (menu.changed)
  ✓ POS cart mirrors to the paired customer display (cart:update relay)
  ✓ a guest socket without a token cannot join a restaurant room
`)}

<h1 id="deploy">12. Deployment process</h1>
<h2>12.1 Local / development</h2>
${code(`
# Requirements: Node 22+, PostgreSQL 16
git clone https://github.com/JainulFirdavus/SmartPOS.git && cd SmartPOS
npm install
npm run setup        # .env with new secrets, 6 databases, migrations, demo data
npm run dev          # 7 services + web app → http://localhost:3100
`)}
<h2>12.2 Production server (cloud VPS)</h2>
${steps([
  'Create an Ubuntu 22.04+ server (2 vCPU, 4 GB RAM is enough to start). Point DNS records at it, e.g. <code>app.example.com</code> and <code>api.example.com</code>.',
  'Install Node 22, PostgreSQL 16 and Nginx (or use a managed Postgres and set the database URLs in <code>.env</code>).',
  'Clone the repository, <code>npm ci</code>, copy <code>.env.example</code> to <code>.env</code> and set strong <code>JWT_SECRET</code>, <code>INTERNAL_KEY</code>, <code>PUBLIC_WEB_URL=https://app.example.com</code>, <code>MAIL_*</code>.',
  'Run <code>npm run setup</code> once (creates databases, runs migrations). On a real deployment you can delete the demo restaurants afterwards or skip setup\'s demo by creating the databases and running each service once (migrations run on start).',
  'Build the web app: <code>npm run build:web</code>. Start everything with a process manager (systemd or PM2) running <code>npm start</code>, or one service per unit for separate scaling.',
  'Put Nginx (or Caddy) in front with HTTPS. HTTPS is required for Bluetooth/USB printing, full-screen kiosks and camera features on devices.',
  'Turn on daily database backups and test a restore.',
])}
<h3>Nginx (HTTPS with websockets)</h3>
${code(`
server {
  listen 443 ssl http2;  server_name app.example.com;
  ssl_certificate /etc/letsencrypt/live/app.example.com/fullchain.pem;
  ssl_certificate_key /etc/letsencrypt/live/app.example.com/privkey.pem;
  client_max_body_size 12m;
  location /socket.io/ { proxy_pass http://127.0.0.1:8080; proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade; proxy_set_header Connection "upgrade"; proxy_set_header Host $host; }
  location /api/ { proxy_pass http://127.0.0.1:8080; proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for; }
  location / { proxy_pass http://127.0.0.1:3100; proxy_set_header Host $host; }
}
`)}
${note('With one public domain, set <code>NEXT_PUBLIC_SOCKET_URL=https://app.example.com</code> when building the web app so screens open the websocket through Nginx instead of port 8080.', 'warn')}
<h3>systemd unit (one unit runs everything)</h3>
${code(`
[Unit]
Description=Smart POS Cloud
After=network.target postgresql.service
[Service]
WorkingDirectory=/opt/smartpos
ExecStart=/usr/bin/npm start
Restart=always
Environment=NODE_ENV=production
User=smartpos
[Install]
WantedBy=multi-user.target
`)}
<h2>12.3 Docker</h2>
${code(`
cp .env.example .env     # set real secrets and PUBLIC_WEB_URL
docker compose up --build -d      # Postgres 16 + the app (web :3100, gateway :8080)
docker compose logs -f app
`)}
<h2>12.4 Updating</h2>
${code(`
git pull && npm ci && npm run build:web
sudo systemctl restart smartpos       # migrations run automatically when each service starts
curl https://app.example.com/api/health
`)}
<h2>12.5 Backups and monitoring</h2>
${ul(['<code>pg_dump</code> each <code>rp_*</code> database nightly (or use the managed database\'s backups) and copy <code>DATA_DIR/uploads</code>.', 'Watch <code>/api/health</code> with an uptime monitor; the Super Admin → System health page shows the same.', 'Logs: each service logs warnings and errors to stdout (journalctl / docker logs).', 'Scale: run more copies of a busy service behind the gateway, or move a database to its own server by setting <code>&lt;SERVICE&gt;_DATABASE_URL</code>.'])}

<h1 id="testing">13. Testing</h1>
${table(['Command', 'What it checks'], [
  ['<code>npm run typecheck</code>', 'TypeScript across all services and the web app'],
  ['<code>npm test</code>', 'Unit tests: pricing, tax, service charge, 5-sen rounding, plan rules, ESC/POS receipts and kitchen tickets'],
  ['<code>npm run test:e2e</code>', 'Full flow through the gateway: pair POS + PIN, guest QR order, accept, kitchen ready, cash checkout, takeaway card sale, reports, plan gating'],
  ['<code>npm run test:socket</code>', 'Real-time events to owner, POS, guest and customer display sockets (chapter 11)'],
  ['<code>npm run docs:api</code> / <code>npm run docs:pdf</code>', 'Regenerate the Swagger spec and these PDFs'],
])}

<h1 id="trouble">14. Troubleshooting</h1>
${table(['Problem', 'Fix'], [
  ['Phones cannot open the QR menu', 'Open the admin with the server\'s Wi-Fi IP before printing QR codes; set <code>PUBLIC_WEB_URL</code>; check the phone is on the same Wi-Fi; allow ports 3100 and 8080 in the firewall.'],
  ['Screens do not update live', 'Check <code>/api/health</code> (realtime must be OK) and that port 8080 is reachable from the device; behind Nginx set <code>NEXT_PUBLIC_SOCKET_URL</code>.'],
  ['"This screen is not paired"', 'Create a new code in Admin → Devices and enter it on <code>/pair</code>. A removed device must be paired again.'],
  ['"Your plan does not include…" (402)', 'Upgrade in Plan &amp; billing, or the super admin enables the feature for that restaurant.'],
  ['Wrong PIN / PIN in use', 'Managers reset PINs in Staff &amp; roles; every PIN must be unique in the restaurant.'],
  ['Network printer does nothing', 'Fixed IP on the printer, port 9100, same network as the server, Send test page; see Print jobs errors.'],
  ['Bluetooth/USB printer not offered', 'Use Chrome/Edge over HTTPS (or localhost); Safari does not support Web Bluetooth/USB.'],
  ['Cash total differs by a few sen', 'Cash rounding to 5 sen is on (Settings → Tax &amp; payments); card and QR are exact.'],
  ['A service shows "down"', 'Restart the app; check the database is running and <code>.env</code> URLs are right; read that service\'s log.'],
])}
`)

/* ===================================================================== STANDALONE ===================================================================== */

const standaloneChapters: [string, string][] = [
  ['s-what', 'What "standalone" means'],
  ['s-hw', 'What you need'],
  ['s-net', 'Network plan'],
  ['s-install', 'Install the server'],
  ['s-boot', 'Start automatically'],
  ['s-https', 'HTTPS on the local network'],
  ['s-connect', 'Connect every device'],
  ['s-print', 'Printers and cash drawer'],
  ['s-offline', 'Internet outages'],
  ['s-backup', 'Backups, power and updates'],
  ['s-remote', 'Remote access (optional)'],
  ['s-check', 'Go-live checklist'],
]

const standalone = page('Smart POS Cloud — Standalone Setup & Connection Guide', `
${cover('Standalone Setup &amp; Connection Guide', 'Run the whole system on one computer inside the restaurant and connect POS terminals, phones, kiosks, kitchen screens and printers over the local network.', 'Standalone guide')}
${toc(standaloneChapters)}

<h1 id="s-what">1. What "standalone" means</h1>
<p>In a <b>standalone</b> setup one computer in the restaurant (the <b>server</b>) runs everything: PostgreSQL, the 6 microservices, the API gateway and the web app. Every screen in the restaurant connects to it over Wi-Fi or cable. The restaurant keeps working when the internet is down because nothing needs the cloud.</p>
${fig(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 380" font-family="-apple-system, Helvetica, Arial, sans-serif"><defs><marker id="a2" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#334155"/></marker></defs><rect width="1000" height="380" fill="#fff"/>
<rect x="360" y="140" width="280" height="110" rx="14" fill="#fff1e6" stroke="#f97316" stroke-width="2"/><text x="500" y="172" text-anchor="middle" font-size="15" font-weight="800">Restaurant server</text><text x="500" y="196" text-anchor="middle" font-size="11" fill="#78716c">Mini PC / Mac mini · fixed IP 192.168.1.20</text><text x="500" y="216" text-anchor="middle" font-size="11" fill="#78716c">PostgreSQL · 6 services · gateway :8080</text><text x="500" y="236" text-anchor="middle" font-size="11" fill="#78716c">web app :3100 · HTTPS proxy :443</text>
<rect x="400" y="20" width="200" height="56" rx="12" fill="#eef2f6" stroke="#334155"/><text x="500" y="46" text-anchor="middle" font-size="13" font-weight="700">Wi-Fi router</text><text x="500" y="64" text-anchor="middle" font-size="10.5" fill="#78716c">DHCP reservations</text>
<line x1="500" y1="76" x2="500" y2="140" stroke="#334155" stroke-width="2"/>
${[['POS terminal', 'cable or Wi-Fi', 40, 20], ['Mobile POS phones', 'Wi-Fi + Bluetooth printer', 40, 120], ['Kiosk', 'Wi-Fi / cable', 40, 220], ['Kitchen display', 'TV / tablet', 40, 310], ['Guest phones', 'guest Wi-Fi → QR menu', 760, 20], ['Order display', 'TV', 760, 120], ['Network printers', 'IP:9100, fixed IP', 760, 220], ['Owner laptop / phone', 'admin portal', 760, 310]].map(([l, s, x, y]) => `<rect x="${x}" y="${y}" width="200" height="54" rx="12" fill="#f8fafc" stroke="#94a3b8"/><text x="${Number(x) + 100}" y="${Number(y) + 23}" text-anchor="middle" font-size="12.5" font-weight="700">${l}</text><text x="${Number(x) + 100}" y="${Number(y) + 41}" text-anchor="middle" font-size="10" fill="#78716c">${s}</text><line x1="${Number(x) < 500 ? Number(x) + 200 : x}" y1="${Number(y) + 27}" x2="${Number(x) < 500 ? 360 : 640}" y2="195" stroke="#94a3b8" stroke-dasharray="4 4" marker-end="url(#a2)"/>`).join('')}
</svg>`, 'Figure 1 — Everything on the restaurant network')}
${table(['', 'Standalone (this guide)', 'Cloud'], [['Where it runs', 'One computer in the restaurant', 'A cloud server'], ['Internet down', 'Keeps working', 'Screens stop'], ['Multiple restaurants', 'Possible, but usually one', 'Yes, the SaaS model'], ['Remote access', 'Optional VPN (chapter 11)', 'Built in'], ['You look after', 'The server, backups, power', 'The provider does']])}

<h1 id="s-hw">2. What you need</h1>
${table(['Item', 'Recommended', 'Notes'], [
  ['Server', 'Mini PC (Intel N100 / i3, 8 GB RAM, 256 GB SSD) or a Mac mini', 'Linux (Ubuntu 22.04+), macOS or Windows 11 with WSL2. Wired to the router.'],
  ['Router', 'Business-grade Wi-Fi router', 'Separate guest Wi-Fi for QR ordering is fine if it can reach the server (see chapter 3).'],
  ['UPS', 'Small UPS for server + router', 'Keeps orders safe during short power cuts.'],
  ['POS terminals', 'Any PC or tablet with Chrome / Edge', 'Touch screen recommended.'],
  ['Mobile POS', 'Android phones with Chrome', 'Bluetooth 58 mm printer for table printing.'],
  ['Kiosk', 'Touch screen PC / large tablet in a stand', 'Chrome in kiosk/full-screen mode.'],
  ['Kitchen / order displays', 'Any TV with a stick PC, or a tablet', 'Chrome.'],
  ['Printers', '80 mm ESC/POS network printers (Epson, Xprinter, Rongta…)', 'One at the counter (with cash drawer), one in the kitchen.'],
])}

<h1 id="s-net">3. Network plan</h1>
${steps([
  'Give the server a <b>fixed IP</b> (DHCP reservation in the router), e.g. <code>192.168.1.20</code>.',
  'Give each <b>network printer</b> a fixed IP (e.g. counter <code>192.168.1.100</code>, kitchen <code>192.168.1.101</code>).',
  'Make sure staff Wi-Fi and the <b>guest Wi-Fi</b> can reach <code>192.168.1.20</code> on ports <b>443</b> (or 3100 and 8080 without HTTPS). Many routers isolate guest Wi-Fi — allow access to the server only.',
  'Optional: create a local name such as <code>pos.local</code> or a router DNS entry <code>pos.myrestaurant.lan</code> → <code>192.168.1.20</code>.',
])}
${table(['Port', 'Service', 'Who needs it'], [['443', 'HTTPS proxy (recommended)', 'Every device'], ['3100', 'Web app', 'Every device (without the proxy)'], ['8080', 'API gateway + websockets', 'Every device (without the proxy)'], ['9100', 'Printers', 'Only the server'], ['5432', 'PostgreSQL', 'Only the server itself — do not open']])}

<h1 id="s-install">4. Install the server</h1>
<h2>Ubuntu / Debian</h2>
${code(`
sudo apt update && sudo apt install -y git curl postgresql
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt install -y nodejs
sudo -u postgres createuser --superuser $USER        # lets the app create its databases

git clone https://github.com/JainulFirdavus/SmartPOS.git /opt/smartpos && cd /opt/smartpos
npm ci
npm run setup                     # creates .env with new secrets, the 6 databases and demo data
`)}
<h2>macOS (Mac mini)</h2>
${code(`
brew install node@22 postgresql@16 && brew services start postgresql@16
git clone https://github.com/JainulFirdavus/SmartPOS.git ~/SmartPOS && cd ~/SmartPOS
npm ci && npm run setup
`)}
<h2>Configure <code>.env</code></h2>
${code(`
PUBLIC_WEB_URL=https://192.168.1.20          # or https://pos.local — printed in table QR codes
PG_BASE_URL=postgresql://localhost:5432
JWT_SECRET=...      INTERNAL_KEY=...           # already random after npm run setup — keep them secret
MAIL_HOST=smtp.gmail.com  MAIL_USER=...  MAIL_PASSWORD=...   # optional: daily report email (needs internet)
`)}
<h2>Build and test</h2>
${code(`
npm run build:web
npm start                         # all services + web app in production mode
curl http://localhost:8080/api/health     # every service "ok": true
`)}
${note('For a real restaurant, sign in as the super admin, create the restaurant (Restaurants → + Restaurant), and delete or ignore the demo restaurants. Change the demo passwords in <code>.env</code> before running setup on a fresh install.', 'warn')}

<h1 id="s-boot">5. Start automatically</h1>
<h2>Linux (systemd)</h2>
${code(`
sudo tee /etc/systemd/system/smartpos.service <<'EOF'
[Unit]
Description=Smart POS Cloud
After=network-online.target postgresql.service
[Service]
WorkingDirectory=/opt/smartpos
ExecStart=/usr/bin/npm start
Restart=always
RestartSec=3
Environment=NODE_ENV=production
User=smartpos
[Install]
WantedBy=multi-user.target
EOF
sudo systemctl enable --now smartpos && systemctl status smartpos
`)}
<h2>macOS (PM2)</h2>
${code(`
npm install -g pm2
cd ~/SmartPOS && pm2 start npm --name smartpos -- start
pm2 save && pm2 startup          # run the command it prints, so it starts after a reboot
`)}
<p>Set the computer to <b>restart automatically after a power failure</b> (BIOS setting on mini PCs; System Settings → Energy on a Mac) and never to sleep.</p>

<h1 id="s-https">6. HTTPS on the local network</h1>
<p>Browsers only allow <b>Bluetooth printing, USB printing, full-screen kiosks</b> and some phone features on HTTPS pages (or <code>localhost</code>). Use Caddy with its built-in local certificate authority:</p>
${code(`
# Ubuntu: sudo apt install -y caddy        macOS: brew install caddy
# /etc/caddy/Caddyfile
https://192.168.1.20, https://pos.local {
  tls internal
  @ws path /socket.io/*
  reverse_proxy @ws 127.0.0.1:8080
  reverse_proxy /api/* 127.0.0.1:8080
  reverse_proxy 127.0.0.1:3100
}
sudo systemctl restart caddy
`)}
${steps([
  'Build the web app so screens open websockets through Caddy: <code>NEXT_PUBLIC_SOCKET_URL=https://192.168.1.20 npm run build:web</code>, then restart.',
  'Install Caddy\'s root certificate on each staff device once (Caddy prints its path, e.g. <code>/var/lib/caddy/.local/share/caddy/pki/authorities/local/root.crt</code>). On Android: Settings → Security → Install certificate. On iPad: AirDrop the file, then Settings → General → About → Certificate Trust Settings.',
  'Guests\' phones do not need the certificate if guest QR codes use plain HTTP: keep <code>http://192.168.1.20:3100</code> as the QR address, or use a real domain with a public certificate (chapter 11).',
])}
${note('Without HTTPS everything still works except Bluetooth/USB printing and full-screen kiosk: use network printers and the print dialog instead.', 'tip')}

<h1 id="s-connect">7. Connect every device</h1>
${table(['Device', 'Open this address', 'Then'], [
  ['Owner laptop / phone', '<code>https://192.168.1.20/login</code>', 'Sign in; set up menu, tables, staff, settings'],
  ['POS terminal', '<code>https://192.168.1.20/pair</code>', 'Code from Admin → Devices → POS; staff PIN'],
  ['Mobile POS phone', '<code>https://192.168.1.20/pair</code>', 'Code for Mobile POS; ⋮ → Bluetooth printer'],
  ['Kiosk', '<code>https://192.168.1.20/pair</code>', 'Code for Kiosk; tap the full-screen button'],
  ['Kitchen display', '<code>https://192.168.1.20/pair</code>', 'Code for Kitchen display; choose the station'],
  ['Order display', '<code>https://192.168.1.20/pair</code>', 'Code for Order display'],
  ['Customer display', '<code>https://192.168.1.20/pair</code>', 'Code for Customer display; type the POS display code'],
  ['Guest phones', 'Scan the table QR', 'Menu and ordering open in the browser'],
])}
<h2>Kiosk lock-down tips</h2>
${ul(['Android: use the screen-pinning feature or a kiosk browser app pointed at <code>/kiosk</code>.', 'Windows: Settings → Accounts → Assigned access (kiosk mode) with Edge, address <code>https://192.168.1.20/kiosk</code>.', 'iPad: Settings → Accessibility → Guided Access.'])}
<h2>Print the table QR codes</h2>
<p>Sign in to the admin <b>from the address guests will use</b> (e.g. <code>http://192.168.1.20:3100</code>), open Tables &amp; QR codes and print. The QR codes contain that address.</p>

<h1 id="s-print">8. Printers and cash drawer</h1>
${steps([
  'Give each network printer a fixed IP (printer self-test page shows it; set it with the vendor tool or the router).',
  'Admin → Settings → Receipts &amp; printers → <b>Network (IP)</b>: counter printer IP, port 9100, paper width; <b>Send test page</b>.',
  'Kitchen tickets: Kitchen printer → Network (IP), kitchen printer IP; tickets print when orders are accepted.',
  'Cash drawer: plug into the counter printer\'s DK port; turn on "Open the cash drawer on cash payments"; choose pin 2 (or 5).',
  'Mobile POS: pair a Bluetooth 58 mm printer from the POS ⋮ menu (HTTPS needed).',
])}

<h1 id="s-offline">9. Internet outages</h1>
${table(['Works without internet', 'Needs internet'], [[ul(['POS, payments (cash, card terminal, DuitNow shown as a QR image), receipts, cash drawer', 'QR ordering for guests on your Wi-Fi', 'Kiosk, kitchen and order displays, customer display', 'Admin portal, reports, Excel export', 'Network printing']), ul(['Daily report email and renewal reminders (sent when the internet is back on the next run)', 'Swagger UI page (loads its script from a CDN)', 'Guests on mobile data instead of your Wi-Fi (unless you publish the server, chapter 11)', 'Card terminal and DuitNow confirmation themselves (your bank)'])]])}

<h1 id="s-backup">10. Backups, power and updates</h1>
<h2>Nightly backup (Linux cron)</h2>
${code(`
# /etc/cron.d/smartpos-backup  — every night at 03:00, keep 14 days
0 3 * * * smartpos for db in rp_identity rp_billing rp_catalog rp_orders rp_print; do pg_dump -Fc $db > /backup/$db-$(date +\\%F).dump; done; tar czf /backup/uploads-$(date +\\%F).tgz -C /opt/smartpos data/uploads; find /backup -mtime +14 -delete
`)}
${ul(['Copy <code>/backup</code> to a USB drive or cloud storage weekly. Test a restore: <code>pg_restore -c -d rp_orders rp_orders-2026-11-30.dump</code>.', 'Keep <code>.env</code> safe (it holds the secrets) — store a copy with the backups.', 'UPS on the server and router; auto power-on after outage.'])}
<h2>Updating</h2>
${code(`
cd /opt/smartpos && git pull && npm ci && npm run build:web && sudo systemctl restart smartpos
`)}
<p>Update outside opening hours. Database migrations run automatically when the services start.</p>

<h1 id="s-remote">11. Remote access (optional)</h1>
${ul(['<b>Owner access from home:</b> install Tailscale (or another VPN) on the server and on the owner\'s phone/laptop, then open <code>http://&lt;tailscale-ip&gt;:3100</code>. Nothing is exposed to the internet.', '<b>Guests on mobile data / online ordering:</b> publish the server with a domain and a public certificate (Cloudflare Tunnel or port-forwarding 443 + Caddy with a real domain). Then set <code>PUBLIC_WEB_URL</code> to that domain and reprint the QR codes.', '<b>Support:</b> the platform super admin can use "Log in as" only if the super admin portal can reach the server (same VPN or a published domain).'])}

<h1 id="s-check">12. Go-live checklist</h1>
${table(['✓', 'Check'], [
  ['☐', 'Server has a fixed IP, starts automatically, does not sleep, is on a UPS'],
  ['☐', '<code>/api/health</code> shows every service OK after a reboot'],
  ['☐', 'Demo passwords changed; real restaurant created; owner and staff accounts with unique PINs'],
  ['☐', 'Menu, options, prices, tax (SST), service charge and payment methods set; DuitNow QR uploaded'],
  ['☐', 'Every POS, kiosk, KDS, ODS and customer display paired and tested'],
  ['☐', 'Counter and kitchen printers print test pages; cash drawer opens on a cash sale'],
  ['☐', 'Table QR codes printed from the guest address and tested on a phone on the guest Wi-Fi'],
  ['☐', 'A full test: QR order → accept → kitchen ready → pay → receipt; void it afterwards'],
  ['☐', 'Nightly backup runs and a restore was tested'],
])}
`)

fs.writeFileSync(path.join(OUT, 'manual.html'), manual)
fs.writeFileSync(path.join(OUT, 'standalone.html'), standalone)

const CHROME = process.env.CHROME_PATH || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => fs.existsSync(p))
if (!CHROME) {
  console.log('HTML written to docs/manual.html and docs/standalone.html. Install Google Chrome (or set CHROME_PATH) to make the PDFs.')
  process.exit(0)
}
for (const [html, pdf] of [['manual.html', 'Smart-POS-Cloud-Manual.pdf'], ['standalone.html', 'Smart-POS-Standalone-Setup.pdf']]) {
  execFileSync(CHROME, ['--headless=new', '--disable-gpu', '--no-pdf-header-footer', `--print-to-pdf=${path.join(OUT, pdf)}`, `file://${path.join(OUT, html)}`], { stdio: 'ignore' })
  console.log(`✓ docs/${pdf}`)
}
console.log('✓ docs/diagrams/*.svg')
