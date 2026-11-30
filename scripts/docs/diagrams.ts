/** Hand-laid SVG diagrams for the manuals (architecture + flow charts). No external tools needed. */

const C = {
  orange: '#f97316', orangeSoft: '#fff1e6', ink: '#1c1917', muted: '#78716c', line: '#d6cfc6',
  blue: '#2563eb', blueSoft: '#e8efff', green: '#16a34a', greenSoft: '#e7f8ee', violet: '#7c3aed', violetSoft: '#f1ebff',
  slate: '#334155', slateSoft: '#eef2f6', red: '#dc2626', redSoft: '#fdecec', amber: '#d97706', amberSoft: '#fff6e0',
}
type Tone = 'orange' | 'blue' | 'green' | 'violet' | 'slate' | 'red' | 'amber'
const tone = (t: Tone) => ({ stroke: C[t], fill: C[`${t}Soft` as keyof typeof C] })
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function text(x: number, y: number, s: string, size = 13, weight = 600, fill = C.ink, anchor = 'middle') {
  return s.split('\n').map((line, i, all) => `<text x="${x}" y="${y + (i - (all.length - 1) / 2) * (size + 3)}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}" dominant-baseline="middle">${esc(line)}</text>`).join('')
}
function box(x: number, y: number, w: number, h: number, label: string, t: Tone = 'slate', sub?: string) {
  const { stroke, fill } = tone(t)
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="${fill}" stroke="${stroke}" stroke-width="1.6"/>` +
    text(x + w / 2, y + h / 2 - (sub ? 8 : 0), label, 13, 700) + (sub ? text(x + w / 2, y + h / 2 + 12, sub, 10.5, 500, C.muted) : '')
}
function pill(x: number, y: number, w: number, h: number, label: string, t: Tone = 'orange') {
  const { stroke } = tone(t)
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="${stroke}"/>` + text(x + w / 2, y + h / 2, label, 12.5, 700, '#fff')
}
function diamond(cx: number, cy: number, w: number, h: number, label: string) {
  return `<polygon points="${cx},${cy - h / 2} ${cx + w / 2},${cy} ${cx},${cy + h / 2} ${cx - w / 2},${cy}" fill="${C.amberSoft}" stroke="${C.amber}" stroke-width="1.6"/>` + text(cx, cy, label, 11.5, 700)
}
function arrow(x1: number, y1: number, x2: number, y2: number, label?: string, dashed = false, color = C.slate) {
  const mx = (x1 + x2) / 2
  const my = (y1 + y2) / 2
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="1.6" ${dashed ? 'stroke-dasharray="5 4"' : ''} marker-end="url(#ah)"/>` +
    (label ? `<rect x="${mx - label.length * 3.3 - 4}" y="${my - 9}" width="${label.length * 6.6 + 8}" height="18" rx="5" fill="#fff"/>` + text(mx, my, label, 10.5, 600, C.muted) : '')
}
/** Orthogonal elbow arrow (horizontal first). */
function elbow(x1: number, y1: number, x2: number, y2: number, label?: string, color = C.slate) {
  return `<polyline points="${x1},${y1} ${x2},${y1} ${x2},${y2}" fill="none" stroke="${color}" stroke-width="1.6" marker-end="url(#ah)"/>` + (label ? `<rect x="${(x1 + x2) / 2 - label.length * 3.3 - 4}" y="${y1 - 9}" width="${label.length * 6.6 + 8}" height="18" rx="5" fill="#fff"/>` + text((x1 + x2) / 2, y1, label, 10.5, 600, C.muted) : '')
}
function svg(w: number, h: number, body: string, title: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="100%" role="img" aria-label="${esc(title)}" font-family="-apple-system, 'Segoe UI', Helvetica, Arial, sans-serif">
<defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${C.slate}"/></marker></defs>
<rect width="${w}" height="${h}" fill="#fff"/>${body}</svg>`
}

/* ---------------- Architecture ---------------- */
export function architecture() {
  let b = ''
  // Clients
  b += text(40, 26, 'CLIENTS (any browser — phones, tablets, PCs, TVs)', 12, 800, C.muted, 'start')
  const clients: [string, string][] = [['Guest phone', 'QR menu & ordering'], ['POS / Mobile POS', 'paired + staff PIN'], ['Kiosk', 'paired device'], ['KDS / ODS', 'kitchen & pickup'], ['Customer display', 'paired to a POS'], ['Restaurant admin', 'owner / manager'], ['Super admin', 'platform team']]
  clients.forEach(([l, s], i) => { b += box(20 + i * 141, 40, 132, 56, l, i === 0 ? 'green' : i >= 5 ? 'violet' : 'orange', s) })
  // Web app
  b += box(150, 150, 420, 64, 'Web app — Next.js  :3100', 'blue', 'every portal & screen · server-renders the QR menu · /api/* rewrite')
  b += box(640, 150, 330, 64, 'Browser printing', 'slate', 'print dialog · Web Bluetooth · WebUSB (ESC/POS)')
  for (let i = 0; i < 7; i++) b += arrow(86 + i * 141, 96, 190 + i * 55, 150, undefined, false, '#a8a29e')
  // Gateway
  b += box(150, 262, 820, 64, 'API gateway  :8080', 'orange', 'REST /api/<service>/*  ·  websocket /socket.io  ·  rate limits  ·  blocks /internal  ·  Swagger UI /api/docs')
  b += arrow(360, 214, 360, 262, 'HTTPS /api')
  b += arrow(570, 182, 640, 182, 'POS · kiosk', true)
  b += `<path d="M 30 96 C 30 230, 100 290, 150 294" fill="none" stroke="${C.slate}" stroke-width="1.6" stroke-dasharray="5 4" marker-end="url(#ah)"/>` + text(60, 250, 'socket.io', 10.5, 600, C.muted)
  // Services
  const svcs: [string, string, string][] = [['identity', ':4001', 'users · roles · devices'], ['billing', ':4002', 'plans · entitlements'], ['catalog', ':4003', 'menu · promotions'], ['orders', ':4004', 'orders · bills · reports'], ['print-notify', ':4006', 'printers · email'], ['realtime', ':4005', 'socket.io rooms']]
  svcs.forEach(([n, p, s], i) => {
    const x = 30 + i * 162
    b += box(x, 378, 150, 66, `${n} ${p}`, n === 'realtime' ? 'violet' : 'slate', s)
    b += arrow(560, 326, x + 75, 378, undefined, false, '#a8a29e')
  })
  // Databases
  const dbs = ['rp_identity', 'rp_billing', 'rp_catalog', 'rp_orders', 'rp_print']
  dbs.forEach((d, i) => {
    const x = 30 + i * 162
    b += `<ellipse cx="${x + 75}" cy="508" rx="70" ry="10" fill="${C.blueSoft}" stroke="${C.blue}" stroke-width="1.4"/><rect x="${x + 5}" y="508" width="140" height="34" fill="${C.blueSoft}" stroke="none"/><path d="M ${x + 5} 508 v 34 a 70 10 0 0 0 140 0 v -34" fill="${C.blueSoft}" stroke="${C.blue}" stroke-width="1.4"/>` + text(x + 75, 528, d, 12, 700, C.blue)
    b += arrow(x + 75, 444, x + 75, 498, undefined, false, '#a8a29e')
  })
  b += box(840, 496, 150, 58, 'rp_bus', 'violet', 'outbox + LISTEN/NOTIFY')
  b += arrow(915, 444, 915, 496, 'events', true, C.violet)
  // Event bus line
  b += `<path d="M 30 600 H 990" stroke="${C.violet}" stroke-width="2" stroke-dasharray="6 5"/>` + text(510, 614, 'Every service publishes events (order.created, menu.changed, subscription.changed …) to rp_bus → realtime pushes them to the right screens', 11, 600, C.violet)
  // External
  b += box(30, 632, 300, 46, 'Network printers  IP:9100', 'slate', 'receipts · kitchen tickets · cash drawer')
  b += box(360, 632, 300, 46, 'SMTP server', 'slate', 'daily report · renewal reminders')
  b += box(690, 632, 300, 46, 'Files  DATA_DIR/uploads', 'slate', 'dish photos · logos · QR images')
  b += `<rect x="28" y="352" width="430" height="20" fill="#fff"/>` + text(34, 362, 'MICROSERVICES (Node.js + Fastify, each with its own database)', 12, 800, C.muted, 'start')
  b += `<rect x="28" y="461" width="380" height="18" fill="#fff"/>` + text(34, 470, 'POSTGRESQL 16 (one server, one database per service)', 12, 800, C.muted, 'start')
  return svg(1020, 690, b, 'Smart POS Cloud architecture')
}

/* ---------------- Request path ---------------- */
export function requestPath() {
  let b = ''
  const lanes = ['Browser / device', 'Web app :3100', 'Gateway :8080', 'orders :4004', 'catalog :4003', 'billing :4002', 'Postgres', 'realtime :4005', 'Other screens']
  lanes.forEach((l, i) => {
    const x = 60 + i * 112
    b += box(x - 50, 14, 100, 40, l, i === 0 || i === 8 ? 'green' : i === 2 ? 'orange' : i === 7 ? 'violet' : i === 6 ? 'blue' : 'slate')
    b += `<line x1="${x}" y1="54" x2="${x}" y2="460" stroke="${C.line}" stroke-dasharray="4 4"/>`
  })
  const X = (i: number) => 60 + i * 112
  const steps: [number, number, number, string][] = [
    [0, 1, 80, 'POST /api/orders/bills/:id/checkout'],
    [1, 2, 112, 'rewrite → gateway'],
    [2, 3, 144, 'proxy (prefix stripped)'],
    [3, 5, 176, 'entitlements? (cached 30 s)'],
    [3, 4, 208, 'resolve prices / stock'],
    [3, 6, 240, 'BEGIN … invoice … COMMIT'],
    [3, 6, 272, 'INSERT outbox + NOTIFY'],
    [6, 7, 304, 'LISTEN rp_events'],
    [7, 8, 336, 'emit to rooms m:<restaurant>, o:<outlet>'],
    [3, 2, 380, '201 invoice JSON'],
    [2, 0, 412, 'response'],
  ]
  for (const [a, z, y, l] of steps) b += arrow(X(a), y, X(z) + (z > a ? -4 : 4), y, l)
  return svg(1060, 470, b, 'Request and event path')
}

/* ---------------- Flow charts ---------------- */
function flow(nodes: string, h: number, title: string) { return svg(1000, h, nodes, title) }

export function qrFlow() {
  let b = ''
  b += pill(40, 20, 180, 40, 'Guest scans table QR', 'green')
  b += box(40, 90, 180, 56, 'Opens /table/<token>', 'slate', 'no app to install')
  b += box(40, 176, 180, 56, 'Menu (MenuLister UI)', 'slate', 'browse · search · offers')
  b += box(40, 262, 180, 56, 'Adds dishes & options', 'slate', 'cart saved on phone')
  b += box(40, 348, 180, 56, 'Place order', 'orange', 'name / phone (optional)')
  b += diamond(330, 376, 170, 76, 'Auto-accept\nQR orders?')
  b += box(450, 262, 200, 56, 'POS rings · "1 new"', 'orange', 'Incoming orders panel')
  b += diamond(550, 376, 150, 70, 'Staff decides')
  b += box(450, 452, 200, 52, 'Rejected', 'red', 'guest sees the reason')
  b += box(720, 348, 220, 56, 'Accepted → joins table bill', 'green', 'stock taken')
  b += box(720, 262, 220, 56, 'Kitchen display ticket', 'violet', 'timer · tick items · Ready')
  b += box(720, 176, 220, 56, 'Guest page: Ready 🔔', 'green', '/order/<token> updates live')
  b += box(720, 90, 220, 56, 'Cashier takes payment', 'orange', 'cash · card · DuitNow QR')
  b += pill(720, 20, 220, 40, 'Invoice · receipt · feedback', 'green')
  b += arrow(130, 60, 130, 90) + arrow(130, 146, 130, 176) + arrow(130, 232, 130, 262) + arrow(130, 318, 130, 348)
  b += arrow(220, 376, 245, 376)
  b += elbow(330, 338, 450, 290, 'no')
  b += `<polyline points="330,414 330,528 690,528 690,376 720,376" fill="none" stroke="${C.slate}" stroke-width="1.6" marker-end="url(#ah)"/>` + `<rect x="490" y="519" width="30" height="18" fill="#fff"/>` + text(505, 528, 'yes', 10.5, 700, C.muted)
  b += arrow(550, 318, 550, 341) + arrow(550, 411, 550, 452, 'reject') + arrow(625, 376, 720, 376, 'accept')
  b += arrow(830, 348, 830, 318) + arrow(830, 262, 830, 232) + arrow(830, 176, 830, 146) + arrow(830, 90, 830, 60)
  b += text(130, 440, 'Guest can also: Call waiter · Ask for bill', 11, 600, C.muted)
  return flow(b, 548, 'QR table ordering flow')
}

export function posFlow() {
  let b = ''
  b += pill(30, 20, 190, 40, 'Cashier enters PIN', 'green')
  b += diamond(125, 120, 190, 76, 'Order type?')
  b += box(30, 200, 190, 56, 'Dine-in: pick a table', 'slate', 'table map · RFID card')
  b += box(250, 200, 190, 56, 'Takeaway / delivery', 'slate')
  b += box(30, 286, 190, 56, 'Tap dishes', 'slate', 'options · notes · custom item')
  b += box(30, 372, 190, 56, 'Send to kitchen', 'orange', 'adds a round to the bill')
  b += box(250, 286, 190, 56, 'Tap dishes', 'slate')
  b += box(250, 372, 190, 56, 'Pay now', 'orange', 'order + invoice in one step')
  b += box(480, 200, 210, 56, 'Bill stays open', 'slate', 'more rounds · QR orders join')
  b += box(480, 286, 210, 56, 'Bill actions', 'violet', 'merge · split · move · cancel')
  b += box(480, 372, 210, 56, 'Payment', 'orange', 'discount · cash keypad · card · QR')
  b += box(740, 286, 220, 56, 'Tax · service · 5-sen rounding', 'slate', 'version check stops double pay')
  b += box(740, 372, 220, 56, 'Invoice INV-YYYYMMDD-0001', 'green', 'receipt print · drawer opens')
  b += pill(740, 458, 220, 40, 'Reports · Excel · daily email', 'green')
  b += arrow(125, 60, 125, 82)
  b += arrow(125, 158, 125, 200, 'dine-in') + elbow(220, 120, 345, 200, 'takeaway')
  b += arrow(125, 256, 125, 286) + arrow(125, 342, 125, 372) + arrow(345, 256, 345, 286) + arrow(345, 342, 345, 372)
  b += `<polyline points="125,428 125,470 465,470 465,228 480,228" fill="none" stroke="${C.slate}" stroke-width="1.6" marker-end="url(#ah)"/>` + `<rect x="270" y="461" width="104" height="18" fill="#fff"/>` + text(322, 470, 'sent to kitchen', 10.5, 600, C.muted) + arrow(585, 256, 585, 286) + arrow(585, 342, 585, 372)
  b += arrow(440, 400, 480, 400) + arrow(690, 400, 740, 314) + arrow(850, 342, 850, 372) + arrow(850, 428, 850, 458)
  return flow(b, 520, 'POS order and payment flow')
}

export function pairingFlow() {
  let b = ''
  b += pill(30, 20, 230, 40, 'Owner: Admin → Devices', 'violet')
  b += box(30, 90, 230, 56, 'Add device: POS / kiosk / KDS…', 'slate', 'plan feature & limit checked')
  b += box(30, 176, 230, 56, '6-digit code (15 min)', 'orange')
  b += pill(330, 20, 260, 40, 'Screen: open /pair', 'green')
  b += box(330, 176, 260, 56, 'Types the code', 'slate')
  b += box(330, 262, 260, 56, 'Device token saved (10 years)', 'green', 'shown in Devices · can be removed')
  b += diamond(460, 376, 200, 76, 'Device type?')
  b += box(650, 90, 300, 56, 'POS / Mobile POS', 'orange', 'staff PIN → 14-hour staff session')
  b += box(650, 176, 300, 56, 'Kiosk', 'slate', 'no PIN · orders as the kiosk')
  b += box(650, 262, 300, 56, 'Kitchen display / Order display', 'slate', 'no PIN needed')
  b += box(650, 348, 300, 56, 'Customer display', 'slate', 'enter the POS display code once')
  b += box(650, 434, 300, 56, 'Removed in admin?', 'red', 'screen is signed out immediately')
  b += arrow(145, 60, 145, 90) + arrow(145, 146, 145, 176) + arrow(260, 204, 330, 204, 'shown to staff')
  b += arrow(460, 60, 460, 176) + arrow(460, 232, 460, 262) + arrow(460, 318, 460, 338)
  b += elbow(560, 376, 650, 118) + arrow(560, 376, 650, 204, '', false, '#a8a29e') + arrow(560, 376, 650, 290, '', false, '#a8a29e') + arrow(560, 376, 650, 376, '', false, '#a8a29e')
  return flow(b, 510, 'Device pairing and sign-in flow')
}

export function kioskFlow() {
  let b = ''
  const steps: [string, string, Tone][] = [['Welcome screen', 'offers carousel · tap to start', 'green'], ['Eat here / Take away', '', 'slate'], ['Menu & offers', 'big photos · categories', 'slate'], ['Options & quantity', 'required choices enforced', 'slate'], ['Review & name', 'edit quantities', 'slate'], ['Place order', 'POST /api/orders/kiosk/orders', 'orange'], ['Queue number K012', 'pay at counter / straight to kitchen', 'green']]
  steps.forEach(([l, s, t], i) => {
    const x = 20 + (i % 4) * 245
    const y = 30 + Math.floor(i / 4) * 140
    b += box(x, y, 220, 64, l, t, s || undefined)
    if (i < steps.length - 1) {
      if (i % 4 === 3) b += `<polyline points="${x + 110},${y + 64} ${x + 110},${y + 102} ${130},${y + 102} ${130},${y + 140}" fill="none" stroke="${C.slate}" stroke-width="1.6" marker-end="url(#ah)"/>`
      else b += arrow(x + 220, y + 32, x + 245, y + 32)
    }
  })
  b += box(755, 170, 220, 64, 'Idle 90 s → reset', 'red', 'next guest starts fresh')
  b += text(500, 270, 'Waiting kiosk orders ring on the POS like QR orders; the ODS shows the number when it is ready.', 11.5, 600, C.muted)
  return flow(b, 290, 'Self-ordering kiosk flow')
}

export function planFlow() {
  let b = ''
  b += pill(20, 20, 220, 40, 'Sign-up → 30-day trial', 'green')
  b += box(20, 90, 220, 56, 'Subscription in billing', 'slate', 'plan · add-ons · overrides')
  b += box(20, 176, 220, 56, 'Entitlements', 'violet', 'features + limits (cached 30 s)')
  b += diamond(380, 204, 200, 80, 'Feature in plan?\nWithin limit?')
  b += box(520, 120, 220, 56, 'Request allowed', 'green')
  b += box(520, 250, 220, 56, 'HTTP 402 plan_required', 'red', 'UI shows lock + Upgrade')
  b += box(780, 250, 200, 56, 'Owner: Plan & billing', 'orange', 'trial: switch now · else request')
  b += box(780, 150, 200, 56, 'Super admin applies', 'violet', 'or records a payment')
  b += box(780, 50, 200, 56, 'subscription.changed', 'violet', 'caches cleared everywhere')
  b += box(250, 330, 260, 52, 'Support session ("log in as")', 'slate', 'bypasses plan checks')
  b += arrow(510, 350, 600, 182, 'always allowed', true)
  b += arrow(130, 60, 130, 90) + arrow(130, 146, 130, 176) + arrow(240, 204, 280, 204)
  b += elbow(380, 164, 520, 148, 'yes') + elbow(380, 244, 520, 278, 'no') + arrow(740, 278, 780, 278) + arrow(880, 250, 880, 206) + arrow(880, 150, 880, 106)
  b += `<polyline points="780,78 250,78 250,118 240,118" fill="none" stroke="${C.violet}" stroke-width="1.4" stroke-dasharray="5 4" marker-end="url(#ah)"/>`
  return flow(b, 400, 'Plans, entitlements and upgrades')
}
