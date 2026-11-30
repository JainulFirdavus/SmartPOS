import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import nodemailer from 'nodemailer'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import {
  ADMIN_ROLES, POS_ROLES,
  HttpError, badRequest, callService, createDb, createService, env, formatMoney, kitchenTicketBytes, localDate, merchantId, migrate, parse,
  receiptBytes, requireInternal, requireMerchant, rowsToCamel, subscribe, testPageBytes, toCamel, z,
} from '@rp/common'
const db = createDb('print')
const MIGRATIONS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../migrations')
const HOST_RE = /^[A-Za-z0-9]([A-Za-z0-9.-]{0,253}[A-Za-z0-9])?$|^\[?[0-9A-Fa-f:]+\]?$/
const id = (req: FastifyRequest) => (req.params as { id: string }).id

type Printer = { mode: string; width: number; host: string; port: number; openDrawerOnCash: boolean; drawerPin: number; autoPrint: boolean; kitchenMode: string; kitchenHost: string; kitchenPort: number }
type Settings = { storeName: string; address: string; phone: string; taxLabel: string; taxNumber: string; receiptFooter: string; currency: string; timezone: string; printer: Printer }

/** Raw ESC/POS over TCP port 9100 (ported from POS printer.js). Works when this service runs on the restaurant's LAN. */
function sendNetwork(host: string, port: number, buf: Uint8Array) {
  if (!HOST_RE.test(host)) return Promise.reject(new HttpError(400, 'Set the printer IP address first (e.g. 192.168.1.100)'))
  return new Promise<void>((resolve, reject) => {
    const sock = net.createConnection({ host, port })
    const fail = (msg: string) => {
      sock.destroy()
      reject(new HttpError(502, msg))
    }
    sock.setTimeout(4000, () => fail(`Printer at ${host}:${port} did not respond. Check it is on and the IP address is right.`))
    sock.once('error', (e: NodeJS.ErrnoException) => fail(`Cannot reach printer at ${host}:${port} (${e.code || e.message})`))
    sock.once('connect', () =>
      sock.end(Buffer.from(buf), () => {
        resolve()
        setTimeout(() => sock.destroy(), 1500).unref()
      }),
    )
  })
}

async function logJob(mid: string, kind: string, target: string, ref: string | null, ok: boolean, error?: string) {
  await db.query('INSERT INTO print_jobs (merchant_id, kind, target, ref, ok, error) VALUES ($1,$2,$3,$4,$5,$6)', [mid, kind, target, ref, ok, error ?? null]).catch(() => {})
}

async function printInvoice(mid: string, invoiceId: string, opts: { reprint?: boolean } = {}) {
  const { invoice, settings } = await callService<{ invoice: any; settings: Settings }>('orders', `/internal/invoices/${invoiceId}`)
  if (invoice.merchantId !== mid) throw new HttpError(404, 'Invoice not found')
  const p = settings.printer
  if (p.mode !== 'network') throw badRequest('Receipts print from this screen (browser, Bluetooth or USB). Network printing is off.')
  const bytes = receiptBytes(
    { ...invoice, cashierName: invoice.cashierName, tableName: invoice.tableName, orderNumbers: invoice.orderNumbers, items: (invoice.items as any[]).map((i) => ({ ...i, modifiers: i.modifiers })) },
    { ...settings, paperWidth: p.width },
    { kickDrawer: !opts.reprint && invoice.paymentMethod === 'cash' && p.openDrawerOnCash, drawerPin: p.drawerPin },
  )
  try {
    await sendNetwork(p.host, p.port || 9100, bytes)
    await logJob(mid, opts.reprint ? 'receipt_reprint' : 'receipt', `${p.host}:${p.port}`, invoice.number, true)
  } catch (err) {
    await logJob(mid, 'receipt', `${p.host}:${p.port}`, invoice.number, false, (err as Error).message)
    throw err
  }
}

async function printKitchen(mid: string, orderId: string) {
  const { order, settings } = await callService<{ order: any; settings: Settings }>('orders', `/internal/orders/${orderId}`)
  if (order.merchantId !== mid) throw new HttpError(404, 'Order not found')
  const p = settings.printer
  if (p.kitchenMode !== 'network') throw badRequest('Kitchen printing is not set to a network printer')
  const items = (order.items as any[]).filter((i) => i.qty > 0).map((i) => ({ name: i.name, qty: i.qty, modifiers: (i.modifiers ?? []).map((m: any) => m.name), note: i.note }))
  const bytes = kitchenTicketBytes({ number: order.number, channel: order.channel, orderType: order.type, tableName: order.tableName, customerName: order.customerName, note: order.note, createdAt: order.createdAt, items }, p.width)
  try {
    await sendNetwork(p.kitchenHost, p.kitchenPort || 9100, bytes)
    await logJob(mid, 'kitchen', `${p.kitchenHost}:${p.kitchenPort}`, order.number, true)
  } catch (err) {
    await logJob(mid, 'kitchen', `${p.kitchenHost}:${p.kitchenPort}`, order.number, false, (err as Error).message)
    throw err
  }
}

/* ---------------- Email ---------------- */

let transport: nodemailer.Transporter | null = null
function mailer() {
  if (!env.mail.host) return null
  transport ??= nodemailer.createTransport({ host: env.mail.host, port: env.mail.port, secure: env.mail.secure, auth: env.mail.user ? { user: env.mail.user, pass: env.mail.password } : undefined })
  return transport
}

async function sendEmail(mid: string | null, to: string[], subject: string, text: string, html?: string) {
  const t = mailer()
  if (!t) {
    await db.query('INSERT INTO email_log (merchant_id, recipients, subject, ok, error) VALUES ($1,$2,$3,false,$4)', [mid, to, subject, 'MAIL_HOST is not configured'])
    throw badRequest('Email is not set up on this server (MAIL_HOST in .env).')
  }
  try {
    await t.sendMail({ from: env.mail.from, to, subject, text, html })
    await db.query('INSERT INTO email_log (merchant_id, recipients, subject, ok) VALUES ($1,$2,$3,true)', [mid, to, subject])
  } catch (err) {
    await db.query('INSERT INTO email_log (merchant_id, recipients, subject, ok, error) VALUES ($1,$2,$3,false,$4)', [mid, to, subject, (err as Error).message])
    throw new HttpError(502, `Email failed: ${(err as Error).message}`)
  }
}

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

/** Daily report email (ported from POS dailyReport.js, simplified). */
function renderDaily(summary: any, settings: Settings, day: string) {
  const money = (v: number) => formatMoney(v, settings.currency)
  const t = summary.totals
  const kpi = (label: string, value: string) => `<td style="padding:12px;background:#fff7ed;border-radius:10px;width:25%"><div style="font-size:12px;color:#9a3412">${esc(label)}</div><div style="font-size:20px;font-weight:700;color:#1c1917">${esc(value)}</div></td>`
  const rows = (headers: string[], data: string[][]) => data.length
    ? `<table cellspacing="0" style="width:100%;border-collapse:collapse"><tr>${headers.map((h, i) => `<th style="text-align:${i ? 'right' : 'left'};padding:6px 8px;border-bottom:2px solid #fed7aa;font-size:12px;color:#78716c">${esc(h)}</th>`).join('')}</tr>${data.map((r) => `<tr>${r.map((c, i) => `<td style="padding:6px 8px;border-bottom:1px solid #f5f5f4;font-size:14px;text-align:${i ? 'right' : 'left'}">${c}</td>`).join('')}</tr>`).join('')}</table>`
    : '<p style="color:#a8a29e">Nothing recorded.</p>'
  const html = `<div style="font-family:Arial,sans-serif;max-width:640px;margin:auto;color:#1c1917">
    <h1 style="font-size:22px;margin:0 0 4px">${esc(settings.storeName)} — daily report</h1><p style="color:#78716c;margin:0 0 18px">${esc(day)}</p>
    <table cellspacing="8" style="width:100%"><tr>${kpi('Net sales', money(t.revenue))}${kpi('Invoices', String(t.invoices))}${kpi('Avg ticket', money(t.avgTicket))}${kpi('Discounts', money(t.discount))}</tr></table>
    <h2 style="font-size:16px;margin:24px 0 8px">Payments</h2>${rows(['Method', 'Count', 'Total'], summary.payments.map((p: any) => [esc(p.method), String(p.count), money(p.total)]))}
    <h2 style="font-size:16px;margin:24px 0 8px">Top items</h2>${rows(['Item', 'Qty', 'Revenue'], summary.items.slice(0, 15).map((i: any) => [esc(i.name), String(i.qty), money(i.revenue)]))}
    <p style="color:#a8a29e;font-size:12px;margin-top:28px">Voided: ${summary.voids.count} (${money(summary.voids.total)}) · Open bills now: ${summary.openBills}</p></div>`
  const text = `${settings.storeName} daily report ${day}\nNet sales: ${money(t.revenue)}\nInvoices: ${t.invoices}\nAverage ticket: ${money(t.avgTicket)}`
  return { html, text }
}

async function sendDaily(mid: string, recipients: string[], day?: string) {
  const { settings, summary } = await callService<{ settings: Settings; summary: any }>('orders', `/internal/reports/daily/${mid}${day ? `?day=${day}` : ''}`)
  const label = day ?? localDate(settings.timezone)
  const { html, text } = renderDaily(summary, settings, label)
  await sendEmail(mid, recipients, `${settings.storeName} — sales report ${label}`, text, html)
}

function startDailyScheduler() {
  setInterval(async () => {
    try {
      const configs = await db.query("SELECT * FROM mail_configs WHERE enabled AND array_length(recipients, 1) > 0")
      for (const c of configs) {
        const settings = await callService<Settings>('orders', `/internal/settings/${c.merchant_id}`).catch(() => null)
        if (!settings) continue
        const today = localDate(settings.timezone)
        const now = new Intl.DateTimeFormat('en-GB', { timeZone: settings.timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date())
        if (c.last_sent_date === today || now < c.send_time) continue
        try {
          await sendDaily(c.merchant_id, c.recipients)
          await db.query('UPDATE mail_configs SET last_sent_date = $2, last_sent_at = now(), last_error = NULL WHERE merchant_id = $1', [c.merchant_id, today])
        } catch (err) {
          await db.query('UPDATE mail_configs SET last_sent_date = $2, last_error = $3 WHERE merchant_id = $1', [c.merchant_id, today, (err as Error).message])
        }
      }
    } catch (err) {
      console.error('[print-notify] daily scheduler', (err as Error).message)
    }
  }, 60_000)
}

/* ---------------- Routes ---------------- */

async function routes(app: FastifyInstance) {
  const admin = { preHandler: requireMerchant({ roles: ADMIN_ROLES }) }
  const pos = { preHandler: requireMerchant({ roles: [...POS_ROLES, 'kitchen'], devices: ['KDS', 'KIOSK'] }) }

  app.post('/test', admin, async (req) => {
    const mid = merchantId(req)
    const { target, host, port, width } = parse(z.object({ target: z.enum(['receipt', 'kitchen']).default('receipt'), host: z.string().optional(), port: z.number().int().optional(), width: z.number().int().optional() }), req.body)
    const settings = await callService<Settings>('orders', `/internal/settings/${mid}`)
    const p = settings.printer
    const h = host ?? (target === 'kitchen' ? p.kitchenHost : p.host)
    const prt = port ?? (target === 'kitchen' ? p.kitchenPort : p.port) ?? 9100
    try {
      await sendNetwork(h, prt, testPageBytes(settings.storeName, width ?? p.width, `Network ${h}:${prt}`))
      await logJob(mid, 'test', `${h}:${prt}`, null, true)
    } catch (err) {
      await logJob(mid, 'test', `${h}:${prt}`, null, false, (err as Error).message)
      throw err
    }
    return { ok: true }
  })

  app.post('/invoices/:id', pos, async (req) => {
    await printInvoice(merchantId(req), id(req), { reprint: (req.query as { reprint?: string }).reprint === '1' })
    return { ok: true }
  })
  app.post('/orders/:id/kitchen', pos, async (req) => {
    await printKitchen(merchantId(req), id(req))
    return { ok: true }
  })
  app.get('/jobs', admin, async (req) => rowsToCamel(await db.query('SELECT * FROM print_jobs WHERE merchant_id = $1 ORDER BY created_at DESC LIMIT 100', [merchantId(req)])))

  app.get('/mail', admin, async (req) => {
    const mid = merchantId(req)
    const row = await db.maybeOne('SELECT * FROM mail_configs WHERE merchant_id = $1', [mid])
    return { ...(row ? toCamel(row) : { enabled: false, recipients: [], sendTime: '22:00' }), smtpConfigured: !!env.mail.host }
  })
  app.put('/mail', admin, async (req) => {
    const mid = merchantId(req)
    const b = parse(z.object({ enabled: z.boolean(), recipients: z.array(z.string().trim().email('Enter valid email addresses')).max(10), sendTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM') }), req.body)
    if (b.enabled && !b.recipients.length) throw badRequest('Add at least one email address')
    const row = await db.one('INSERT INTO mail_configs (merchant_id, enabled, recipients, send_time) VALUES ($1,$2,$3,$4) ON CONFLICT (merchant_id) DO UPDATE SET enabled = $2, recipients = $3, send_time = $4, updated_at = now() RETURNING *', [mid, b.enabled, b.recipients, b.sendTime])
    return toCamel(row)
  })
  app.post('/mail/test', admin, async (req) => {
    const mid = merchantId(req)
    const row = await db.maybeOne('SELECT * FROM mail_configs WHERE merchant_id = $1', [mid])
    if (!row?.recipients?.length) throw badRequest('Save at least one recipient first')
    await sendDaily(mid, row.recipients)
    return { ok: true }
  })

  app.post('/internal/email', { preHandler: requireInternal }, async (req) => {
    const b = parse(z.object({ to: z.array(z.string().email()).min(1), subject: z.string().max(200), text: z.string().max(20000), html: z.string().max(200000).optional(), merchantId: z.string().optional() }), req.body)
    await sendEmail(b.merchantId ?? null, b.to, b.subject, b.text, b.html)
    return { ok: true }
  })
}

/** Automatic printing for network printers: kitchen tickets when orders are accepted, receipts when bills are paid. */
function startAutoPrint() {
  subscribe(async (event) => {
    const mid = event.data?.merchantId
    if (!mid) return
    try {
      if (event.type === 'order.accepted' || (event.type === 'order.created' && event.data.order?.status === 'accepted')) {
        const settings = await callService<Settings>('orders', `/internal/settings/${mid}`)
        if (settings.printer.kitchenMode === 'network') await printKitchen(mid, event.data.order.id)
      } else if (event.type === 'invoice.created') {
        const settings = await callService<Settings>('orders', `/internal/settings/${mid}`)
        if (settings.printer.mode === 'network' && settings.printer.autoPrint) await printInvoice(mid, event.data.invoiceId)
      }
    } catch (err) {
      console.error('[print-notify] auto print', (err as Error).message)
    }
  }, (type) => ['order.accepted', 'order.created', 'invoice.created'].includes(type))
}

await migrate(db, MIGRATIONS)
await createService('print', routes)
startAutoPrint()
startDailyScheduler()
