import ExcelJS from 'exceljs'
import { badRequest, round2 } from '@rp/common'
import { db } from './core'

export function parseRange(q: { from?: string; to?: string; tz?: string }, defaultTz: string) {
  const now = new Date()
  let tz = q.tz || defaultTz
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz })
  } catch {
    tz = defaultTz
  }
  const startOfToday = new Date(new Date().toLocaleString('en-US', { timeZone: tz }))
  startOfToday.setHours(0, 0, 0, 0)
  const offset = new Date(now.toLocaleString('en-US', { timeZone: tz })).getTime() - now.getTime()
  const from = q.from ? new Date(q.from) : new Date(startOfToday.getTime() - offset)
  const to = q.to ? new Date(q.to) : now
  if (isNaN(+from) || isNaN(+to) || from > to) throw badRequest('Invalid date range')
  return { from, to, tz }
}

const PAID = "status = 'paid'"

/** Preset reports (all plans): totals, series, top items, payments, hours, order types (ported from POS stats.js). */
export async function summary(mid: string, from: Date, to: Date, tz: string, outletId?: string | null) {
  const days = (to.getTime() - from.getTime()) / 864e5
  const bucket = days <= 1.01 ? 'HH24:00' : days > 62 ? 'YYYY-MM' : 'YYYY-MM-DD'
  const where = `merchant_id = $1 AND created_at BETWEEN $2 AND $3 AND ($5::uuid IS NULL OR outlet_id = $5)`
  const p = [mid, from, to, tz, outletId ?? null]
  const [totals, series, items, payments, hours, types, voids, openBills, categories] = await Promise.all([
    db.one(`SELECT count(*)::int AS invoices, COALESCE(sum(total),0) AS revenue, COALESCE(sum(subtotal),0) AS gross, COALESCE(sum(discount),0) AS discount, COALESCE(sum(tax),0) AS tax, COALESCE(sum(service_charge),0) AS service_charge, COALESCE(sum(cost),0) AS cost, COALESCE(avg(total),0) AS avg_ticket FROM invoices WHERE ${where} AND ${PAID} AND $4::text IS NOT NULL`, p),
    db.query(`SELECT to_char(created_at AT TIME ZONE $4, '${bucket}') AS label, count(*)::int AS invoices, sum(total) AS revenue FROM invoices WHERE ${where} AND ${PAID} GROUP BY 1 ORDER BY 1`, p),
    db.query(`SELECT li->>'name' AS name, sum((li->>'qty')::int)::int AS qty, sum((li->>'total')::numeric) AS revenue, sum(COALESCE((li->>'cost')::numeric,0)) AS cost FROM invoices, jsonb_array_elements(items) li WHERE ${where} AND ${PAID} AND $4::text IS NOT NULL GROUP BY 1 ORDER BY revenue DESC LIMIT 50`, p),
    db.query(`SELECT payment_method AS method, count(*)::int AS count, sum(total) AS total FROM invoices WHERE ${where} AND ${PAID} AND $4::text IS NOT NULL GROUP BY 1 ORDER BY total DESC`, p),
    db.query(`SELECT extract(hour FROM created_at AT TIME ZONE $4)::int AS hour, count(*)::int AS invoices, sum(total) AS revenue FROM invoices WHERE ${where} AND ${PAID} GROUP BY 1`, p),
    db.query(`SELECT order_type AS type, count(*)::int AS count, sum(total) AS total FROM invoices WHERE ${where} AND ${PAID} AND $4::text IS NOT NULL GROUP BY 1`, p),
    db.one(`SELECT count(*)::int AS count, COALESCE(sum(total),0) AS total FROM invoices WHERE ${where} AND status = 'void' AND $4::text IS NOT NULL`, p),
    db.one(`SELECT count(*)::int AS count FROM bills WHERE merchant_id = $1 AND status = 'open' AND ($2::uuid IS NULL OR outlet_id = $2)`, [mid, outletId ?? null]),
    db.query(`SELECT li->>'categoryId' AS category_id, sum((li->>'qty')::int)::int AS qty, sum((li->>'total')::numeric) AS revenue FROM invoices, jsonb_array_elements(items) li WHERE ${where} AND ${PAID} AND $4::text IS NOT NULL GROUP BY 1 ORDER BY revenue DESC`, p),
  ])
  const byHour = new Map(hours.map((h) => [h.hour, h]))
  return {
    range: { from, to, tz },
    totals: { ...totals, revenue: round2(totals.revenue), avgTicket: round2(totals.avg_ticket), profit: round2(totals.revenue - totals.tax - totals.service_charge - totals.cost), serviceCharge: totals.service_charge },
    series: series.map((s) => ({ label: s.label, invoices: s.invoices, revenue: round2(s.revenue) })),
    items: items.map((i) => ({ ...i, revenue: round2(i.revenue), cost: round2(i.cost) })),
    payments: payments.map((x) => ({ ...x, total: round2(x.total) })),
    hours: Array.from({ length: 24 }, (_, h) => ({ hour: h, label: `${String(h).padStart(2, '0')}:00`, invoices: byHour.get(h)?.invoices ?? 0, revenue: round2(byHour.get(h)?.revenue ?? 0) })),
    orderTypes: types.map((x) => ({ ...x, total: round2(x.total) })),
    categories: categories.map((c) => ({ categoryId: c.category_id, qty: c.qty, revenue: round2(c.revenue) })),
    voids: { count: voids.count, total: round2(voids.total) },
    openBills: openBills.count,
  }
}

/** Advanced reports (Premium): channels, staff, outlets, order speed. */
export async function advanced(mid: string, from: Date, to: Date, outletId?: string | null) {
  const p = [mid, from, to, outletId ?? null]
  const where = 'merchant_id = $1 AND created_at BETWEEN $2 AND $3 AND ($4::uuid IS NULL OR outlet_id = $4)'
  const [channels, staff, outlets, speed, rejected] = await Promise.all([
    db.query(`SELECT channel, count(*)::int AS orders, sum(subtotal) AS value FROM orders WHERE ${where} AND status NOT IN ('rejected','cancelled','pending') GROUP BY 1 ORDER BY value DESC`, p),
    db.query(`SELECT COALESCE(cashier_name, '—') AS name, count(*)::int AS invoices, sum(total) AS revenue, sum(discount) AS discounts FROM invoices WHERE ${where} AND status = 'paid' GROUP BY 1 ORDER BY revenue DESC`, p),
    db.query(`SELECT outlet_id, count(*)::int AS invoices, sum(total) AS revenue FROM invoices WHERE ${where} AND status = 'paid' GROUP BY 1 ORDER BY revenue DESC`, p),
    db.one(`SELECT COALESCE(avg(extract(epoch FROM accepted_at - created_at)) FILTER (WHERE channel IN ('QR','KIOSK')), 0) AS accept_seconds, COALESCE(avg(extract(epoch FROM ready_at - accepted_at)), 0) AS prep_seconds FROM orders WHERE ${where} AND accepted_at IS NOT NULL`, p),
    db.one(`SELECT count(*)::int AS count FROM orders WHERE ${where} AND status = 'rejected'`, p),
  ])
  return {
    channels: channels.map((c) => ({ ...c, value: round2(c.value) })),
    staff: staff.map((s) => ({ ...s, revenue: round2(s.revenue), discounts: round2(s.discounts) })),
    outlets: outlets.map((o) => ({ outletId: o.outlet_id, invoices: o.invoices, revenue: round2(o.revenue) })),
    speed: { acceptSeconds: Math.round(speed.accept_seconds), prepSeconds: Math.round(speed.prep_seconds) },
    rejectedOrders: rejected.count,
  }
}

/** Branches side by side: sales in the period plus what is happening right now, one row per outlet. */
export async function branches(mid: string, from: Date, to: Date, outletId?: string | null) {
  const p = [mid, from, to, outletId ?? null]
  const recent = "created_at > now() - interval '24 hours'"
  const [sales, live, bills] = await Promise.all([
    db.query(`SELECT outlet_id, count(*)::int AS invoices, COALESCE(sum(total),0) AS revenue, COALESCE(avg(total),0) AS avg_ticket, COALESCE(sum(discount),0) AS discount FROM invoices WHERE merchant_id = $1 AND created_at BETWEEN $2 AND $3 AND ($4::uuid IS NULL OR outlet_id = $4) AND status = 'paid' GROUP BY 1`, p),
    db.query(`SELECT outlet_id, count(*) FILTER (WHERE status = 'pending' AND ${recent})::int AS pending, count(*) FILTER (WHERE status IN ('accepted','preparing') AND ${recent})::int AS cooking, count(*) FILTER (WHERE status = 'ready' AND ${recent})::int AS ready, count(*) FILTER (WHERE created_at BETWEEN $2 AND $3 AND status NOT IN ('rejected','cancelled'))::int AS orders FROM orders WHERE merchant_id = $1 AND ($4::uuid IS NULL OR outlet_id = $4) AND created_at > LEAST($2, now() - interval '24 hours') GROUP BY 1`, p),
    db.query(`SELECT outlet_id, count(*)::int AS open_bills FROM bills WHERE merchant_id = $1 AND ($2::uuid IS NULL OR outlet_id = $2) AND status = 'open' GROUP BY 1`, [mid, outletId ?? null]),
  ])
  const ids = new Set([...sales, ...live, ...bills].map((r) => r.outlet_id as string))
  return [...ids].map((id) => {
    const s = sales.find((r) => r.outlet_id === id)
    const l = live.find((r) => r.outlet_id === id)
    return {
      outletId: id,
      invoices: s?.invoices ?? 0,
      revenue: round2(s?.revenue ?? 0),
      avgTicket: round2(s?.avg_ticket ?? 0),
      discount: round2(s?.discount ?? 0),
      orders: l?.orders ?? 0,
      pending: l?.pending ?? 0,
      cooking: l?.cooking ?? 0,
      ready: l?.ready ?? 0,
      openBills: bills.find((r) => r.outlet_id === id)?.open_bills ?? 0,
    }
  })
}

const secs = (v: unknown) => Math.round(Number(v ?? 0))

/**
 * Kitchen times in a period. "Received" is when the kitchen got the order (accepted, or created when sent straight
 * to the kitchen); "wait" is received → started; "cook" is started (or received, if never started) → done.
 */
export async function kitchenTimes(mid: string, from: Date, to: Date, outletId?: string | null) {
  const p = [mid, from, to, outletId ?? null]
  const items = `FROM order_items i JOIN orders o ON o.id = i.order_id
    WHERE o.merchant_id = $1 AND o.created_at BETWEEN $2 AND $3 AND ($4::uuid IS NULL OR o.outlet_id = $4) AND i.qty > 0 AND i.kds_done_at IS NOT NULL`
  const received = 'COALESCE(o.accepted_at, o.created_at)'
  const [stations, dishes, orders, totals] = await Promise.all([
    db.query(`SELECT i.station, count(*)::int AS items, sum(i.qty)::int AS qty,
        avg(extract(epoch FROM i.kds_started_at - ${received})) FILTER (WHERE i.kds_started_at IS NOT NULL) AS wait,
        avg(extract(epoch FROM i.kds_done_at - COALESCE(i.kds_started_at, ${received}))) AS cook,
        max(extract(epoch FROM i.kds_done_at - ${received})) AS slowest
      ${items} GROUP BY 1 ORDER BY items DESC`, p),
    db.query(`SELECT i.name, i.station, count(*)::int AS times, sum(i.qty)::int AS qty,
        avg(extract(epoch FROM i.kds_done_at - COALESCE(i.kds_started_at, ${received}))) AS cook
      ${items} GROUP BY 1, 2 ORDER BY cook DESC LIMIT 25`, p),
    db.query(`SELECT o.id, o.number, o.type, o.channel, o.table_name, o.status, ${received} AS received_at, o.kitchen_started_at, o.ready_at, o.served_at,
        (SELECT json_agg(json_build_object('name', i.name, 'qty', i.qty, 'station', i.station, 'startedAt', i.kds_started_at, 'startedBy', i.kds_started_by, 'doneAt', i.kds_done_at, 'doneBy', i.kds_done_by) ORDER BY i.created_at)
           FROM order_items i WHERE i.order_id = o.id AND i.qty > 0) AS items
      FROM orders o WHERE o.merchant_id = $1 AND o.created_at BETWEEN $2 AND $3 AND ($4::uuid IS NULL OR o.outlet_id = $4)
        AND o.status IN ('accepted','preparing','ready','served','completed')
      ORDER BY o.created_at DESC LIMIT 100`, p),
    db.one(`SELECT count(*)::int AS orders,
        avg(extract(epoch FROM o.ready_at - COALESCE(o.accepted_at, o.created_at))) FILTER (WHERE o.ready_at IS NOT NULL) AS to_ready,
        avg(extract(epoch FROM o.kitchen_started_at - COALESCE(o.accepted_at, o.created_at))) FILTER (WHERE o.kitchen_started_at IS NOT NULL) AS to_start,
        avg(extract(epoch FROM o.served_at - o.ready_at)) FILTER (WHERE o.served_at IS NOT NULL AND o.ready_at IS NOT NULL) AS to_serve,
        count(*) FILTER (WHERE o.ready_at - COALESCE(o.accepted_at, o.created_at) > interval '20 minutes')::int AS late
      FROM orders o WHERE o.merchant_id = $1 AND o.created_at BETWEEN $2 AND $3 AND ($4::uuid IS NULL OR o.outlet_id = $4) AND o.status IN ('accepted','preparing','ready','served','completed')`, p),
  ])
  return {
    totals: { orders: totals.orders, late: totals.late, toStart: secs(totals.to_start), toReady: secs(totals.to_ready), toServe: secs(totals.to_serve) },
    stations: stations.map((x) => ({ station: x.station, items: x.items, qty: x.qty, wait: secs(x.wait), cook: secs(x.cook), slowest: secs(x.slowest) })),
    dishes: dishes.map((x) => ({ name: x.name, station: x.station, times: x.times, qty: x.qty, cook: secs(x.cook) })),
    orders: orders.map((o) => ({ id: o.id, number: o.number, type: o.type, channel: o.channel, tableName: o.table_name, status: o.status, receivedAt: o.received_at, startedAt: o.kitchen_started_at, readyAt: o.ready_at, servedAt: o.served_at, items: o.items ?? [] })),
  }
}

type Column = { header: string; key: string; width: number; type?: 'money' | 'number' }

export async function exportReport(mid: string, type: string, from: Date, to: Date, tz: string, currency: string, outletId?: string | null) {
  const branch = outletId ?? null
  const dt = new Intl.DateTimeFormat('en-GB', { timeZone: tz, dateStyle: 'short', timeStyle: 'short' })
  let title = ''
  let columns: Column[] = []
  let rows: Record<string, unknown>[] = []
  if (type === 'invoices') {
    title = 'Invoice register'
    columns = [
      { header: 'Invoice #', key: 'number', width: 20 }, { header: 'Date', key: 'date', width: 17 }, { header: 'Type', key: 'type', width: 10 }, { header: 'Table', key: 'table', width: 10 },
      { header: 'Cashier', key: 'cashier', width: 14 }, { header: 'Subtotal', key: 'subtotal', width: 12, type: 'money' }, { header: 'Discount', key: 'discount', width: 11, type: 'money' },
      { header: 'Service', key: 'service', width: 11, type: 'money' }, { header: 'Tax', key: 'tax', width: 10, type: 'money' }, { header: 'Rounding', key: 'rounding', width: 10, type: 'money' },
      { header: 'Total', key: 'total', width: 12, type: 'money' }, { header: 'Payment', key: 'payment', width: 10 }, { header: 'Status', key: 'status', width: 8 },
    ]
    const list = await db.query('SELECT * FROM invoices WHERE merchant_id = $1 AND created_at BETWEEN $2 AND $3 AND ($4::uuid IS NULL OR outlet_id = $4) ORDER BY created_at', [mid, from, to, branch])
    rows = list.map((i) => ({ number: i.number, date: dt.format(i.created_at), type: i.order_type, table: i.table_name ?? '', cashier: i.cashier_name ?? '', subtotal: i.subtotal, discount: i.discount, service: i.service_charge, tax: i.tax, rounding: i.rounding, total: i.total, payment: i.payment_method, status: i.status }))
  } else if (type === 'items') {
    title = 'Item sales'
    columns = [{ header: 'Item', key: 'name', width: 32 }, { header: 'Qty', key: 'qty', width: 8, type: 'number' }, { header: 'Revenue', key: 'revenue', width: 13, type: 'money' }, { header: 'Cost', key: 'cost', width: 12, type: 'money' }, { header: 'Profit', key: 'profit', width: 12, type: 'money' }]
    const list = await db.query(`SELECT li->>'name' AS name, sum((li->>'qty')::int)::int AS qty, sum((li->>'total')::numeric) AS revenue, sum(COALESCE((li->>'cost')::numeric,0)) AS cost FROM invoices, jsonb_array_elements(items) li WHERE merchant_id = $1 AND created_at BETWEEN $2 AND $3 AND ($4::uuid IS NULL OR outlet_id = $4) AND status = 'paid' GROUP BY 1 ORDER BY revenue DESC`, [mid, from, to, branch])
    rows = list.map((r) => ({ ...r, profit: round2(r.revenue - r.cost) }))
  } else if (type === 'daily') {
    title = 'Daily sales'
    columns = [{ header: 'Date', key: 'day', width: 14 }, { header: 'Invoices', key: 'invoices', width: 10, type: 'number' }, { header: 'Gross', key: 'gross', width: 13, type: 'money' }, { header: 'Discount', key: 'discount', width: 12, type: 'money' }, { header: 'Tax', key: 'tax', width: 11, type: 'money' }, { header: 'Net sales', key: 'revenue', width: 13, type: 'money' }, { header: 'Cash', key: 'cash', width: 12, type: 'money' }, { header: 'Card', key: 'card', width: 12, type: 'money' }, { header: 'QR', key: 'qr', width: 12, type: 'money' }]
    rows = await db.query(
      `SELECT to_char(created_at AT TIME ZONE $4, 'YYYY-MM-DD') AS day, count(*)::int AS invoices, sum(subtotal) AS gross, sum(discount) AS discount, sum(tax) AS tax, sum(total) AS revenue,
        sum(total) FILTER (WHERE payment_method = 'cash') AS cash, sum(total) FILTER (WHERE payment_method = 'card') AS card, sum(total) FILTER (WHERE payment_method = 'qr') AS qr
       FROM invoices WHERE merchant_id = $1 AND created_at BETWEEN $2 AND $3 AND ($5::uuid IS NULL OR outlet_id = $5) AND status = 'paid' GROUP BY 1 ORDER BY 1`,
      [mid, from, to, tz, branch],
    )
  } else throw badRequest('Unknown report')

  const wb = new ExcelJS.Workbook()
  wb.creator = 'Restaurant POS'
  const ws = wb.addWorksheet(title)
  ws.addRow([title]).font = { bold: true, size: 14 }
  ws.addRow([`${new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(from)} to ${new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(to)} · ${currency}`])
  ws.addRow([])
  const header = ws.addRow(columns.map((c) => c.header))
  header.font = { bold: true, color: { argb: 'FFFFFFFF' } }
  header.eachCell((cell) => { cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF97316' } } })
  for (const r of rows) ws.addRow(columns.map((c) => (c.type ? Number(r[c.key] ?? 0) : r[c.key] ?? '')))
  columns.forEach((c, i) => {
    const col = ws.getColumn(i + 1)
    col.width = c.width
    if (c.type === 'money') col.numFmt = '#,##0.00'
  })
  const csv = [columns.map((c) => c.header).join(','), ...rows.map((r) => columns.map((c) => `"${String(r[c.key] ?? '').replace(/"/g, '""')}"`).join(','))].join('\n')
  return { title, workbook: wb, csv }
}
