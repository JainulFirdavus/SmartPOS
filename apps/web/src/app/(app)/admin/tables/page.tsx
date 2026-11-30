'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { Download, ExternalLink, Pencil, Plus, Printer, QrCode, RefreshCw, Trash2 } from 'lucide-react'
import { Badge, Button, Card, EmptyState, Field, IconButton, Input, Modal, PageHeader, Spinner, Toggle, UpgradeNotice, useUI } from '@/components/ui'
import { api } from '@/lib/api'
import { useData } from '@/lib/hooks'
import { money } from '@/lib/format'
import { useAdmin, useAdminEvents } from '../session'

type Table = { id: string; name: string; area: string; seats: number; qrToken: string; rfidUid: string | null; isActive: boolean; billId: string | null; billTotal: number; guests: number | null; pendingOrders: number }

export default function TablesPage() {
  const { token, has, me, currency } = useAdmin()
  const { toast, confirm } = useUI()
  const { data, loading, reload } = useData<Table[]>('/orders/tables', token)
  useAdminEvents(['tables.changed', 'bill.changed', 'order.*'], useCallback(() => void reload(), [reload]))
  const [edit, setEdit] = useState<Partial<Table> | null>(null)
  const [bulk, setBulk] = useState(false)
  const [preview, setPreview] = useState<Table | null>(null)
  const [origin, setOrigin] = useState('')
  useEffect(() => setOrigin(window.location.origin), [])
  const qrUrl = (t: Table) => `${origin}/table/${t.qrToken}`
  const areas = useMemo(() => [...new Set((data ?? []).map((t) => t.area))], [data])
  const isLocal = /localhost|127\.0\.0\.1/.test(origin)

  if (!has('tables')) return <UpgradeNotice feature="Table management" />
  return (
    <>
      <PageHeader title="Tables & QR codes" subtitle={has('qr_ordering') ? 'Each table has its own QR code. Guests scan it to see the menu and order straight to your POS.' : 'Each table has its own QR code showing your digital menu. Upgrade to Standard to let guests order from it.'}
        actions={<><Button variant="secondary" icon={<Printer className="size-4" />} onClick={() => window.print()} disabled={!data?.length}>Print all QR codes</Button><Button variant="secondary" onClick={() => setBulk(true)}>Add many</Button><Button icon={<Plus className="size-4" />} onClick={() => setEdit({ name: '', area: areas[0] ?? 'Main', seats: 4, isActive: true })}>Table</Button></>} />
      {isLocal && <div className="mb-5 rounded-2xl border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-warning"><b>Tip:</b> you opened the admin on <b>localhost</b>, so these QR codes only work on this computer. Open the admin with this computer’s Wi-Fi IP address (for example http://192.168.1.20:3100) and the QR codes will work on guests’ phones.</div>}
      {loading && !data ? <Spinner /> : data?.length ? areas.map((area) => (
        <section key={area} className="mb-8">
          <h2 className="mb-3 font-display text-lg font-bold">{area} <span className="text-sm font-medium text-muted">· {data.filter((t) => t.area === area).length} tables</span></h2>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
            {data.filter((t) => t.area === area).map((t) => (
              <Card key={t.id} className={`!p-4 ${t.isActive ? '' : 'opacity-50'}`}>
                <div className="flex items-start justify-between">
                  <div><div className="font-display text-2xl font-extrabold">{t.name}</div><div className="text-xs text-muted">{t.seats} seats</div></div>
                  {t.billId ? <Badge tone="warning" dot>Occupied</Badge> : <Badge tone="success" dot>Free</Badge>}
                </div>
                <button className="mx-auto my-3 block rounded-xl bg-white p-2" onClick={() => setPreview(t)} aria-label={`Show QR for ${t.name}`}>{origin && <QRCodeSVG value={qrUrl(t)} size={96} />}</button>
                <div className="flex min-h-5 items-center justify-between text-xs">
                  {t.billId ? <span className="font-bold">{money(t.billTotal, currency)} · {t.guests} pax</span> : <span className="text-muted">No open bill</span>}
                  {t.pendingOrders > 0 && <Badge tone="warning">{t.pendingOrders} new</Badge>}
                </div>
                <div className="mt-2 flex justify-end gap-0.5 border-t border-line pt-2">
                  <IconButton label="Open guest page" onClick={() => window.open(qrUrl(t), '_blank')}><ExternalLink className="size-4" /></IconButton>
                  <IconButton label="Edit" onClick={() => setEdit(t)}><Pencil className="size-4" /></IconButton>
                  <IconButton label="Delete" onClick={async () => { if (await confirm({ title: `Delete table ${t.name}?`, message: 'Its printed QR code stops working.', danger: true, confirmLabel: 'Delete' })) { try { await api(`/orders/tables/${t.id}`, { method: 'DELETE', token }); void reload() } catch (e) { toast((e as Error).message, 'error') } } }}><Trash2 className="size-4" /></IconButton>
                </div>
              </Card>
            ))}
          </div>
        </section>
      )) : <Card><EmptyState icon={<QrCode className="size-6" />} title="No tables yet" action={<Button onClick={() => setBulk(true)}>Create tables T1–T10</Button>}>Create your tables, then print their QR codes and stick them on the tables.</EmptyState></Card>}

      {/* Printable QR sheet (only visible when printing) */}
      <div className="print-sheet hidden print:block">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10mm', padding: '10mm' }}>
          {(data ?? []).filter((t) => t.isActive).map((t) => (
            <div key={t.id} style={{ border: '1px dashed #bbb', borderRadius: 12, padding: '6mm', textAlign: 'center', breakInside: 'avoid', fontFamily: 'sans-serif' }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#f97316', letterSpacing: 2 }}>{me.merchant.name.toUpperCase()}</div>
              <div style={{ fontSize: 30, fontWeight: 800, margin: '2mm 0' }}>Table {t.name}</div>
              {origin && <QRCodeSVG value={qrUrl(t)} size={150} />}
              <div style={{ marginTop: '3mm', fontSize: 13, fontWeight: 700 }}>Scan to see the menu{has('qr_ordering') ? ' & order' : ''}</div>
              <div style={{ fontSize: 10, color: '#888' }}>No app needed · use your phone camera</div>
            </div>
          ))}
        </div>
      </div>

      {preview && <Modal open onClose={() => setPreview(null)} title={`Table ${preview.name}`} size="sm" footer={<>
        <Button variant="ghost" className="mr-auto" icon={<RefreshCw className="size-4" />} onClick={async () => { if (await confirm({ title: 'Make a new QR code?', message: 'The old printed QR code for this table will stop working.', confirmLabel: 'New QR code' })) { await api(`/orders/tables/${preview.id}/new-qr`, { method: 'POST', token }); setPreview(null); void reload() } }}>New code</Button>
        <Button variant="secondary" icon={<Download className="size-4" />} onClick={() => downloadQr(preview.name)}>Download</Button>
      </>}>
        <div className="grid justify-items-center gap-3">
          <div id="qr-download" className="rounded-2xl bg-white p-4"><QRCodeSVG value={qrUrl(preview)} size={240} includeMargin /></div>
          <a href={qrUrl(preview)} target="_blank" rel="noreferrer" className="break-all text-center text-xs text-primary">{qrUrl(preview)}</a>
        </div>
      </Modal>}
      {edit && <TableModal table={edit} areas={areas} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); void reload() }} />}
      {bulk && <BulkModal onClose={() => setBulk(false)} onSaved={() => { setBulk(false); void reload() }} />}
    </>
  )
}

function downloadQr(name: string) {
  const svg = document.querySelector('#qr-download svg')
  if (!svg) return
  const blob = new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' })
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `table-${name}-qr.svg` })
  a.click()
}

function TableModal({ table, areas, onClose, onSaved }: { table: Partial<Table>; areas: string[]; onClose: () => void; onSaved: () => void }) {
  const { token } = useAdmin()
  const { toast } = useUI()
  const [f, setF] = useState({ name: table.name ?? '', area: table.area ?? 'Main', seats: table.seats ?? 4, rfidUid: table.rfidUid ?? '', isActive: table.isActive ?? true })
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    try {
      await api(table.id ? `/orders/tables/${table.id}` : '/orders/tables', { method: table.id ? 'PUT' : 'POST', body: { ...f, seats: Number(f.seats), rfidUid: f.rfidUid || null }, token })
      onSaved()
    } catch (e) {
      toast((e as Error).message, 'error')
      setBusy(false)
    }
  }
  return (
    <Modal open onClose={onClose} title={table.id ? `Edit ${table.name}` : 'New table'} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save} disabled={!f.name.trim()}>Save</Button></>}>
      <div className="grid gap-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Table name"><Input value={f.name} autoFocus onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="T11" /></Field>
          <Field label="Seats"><Input type="number" min={1} value={f.seats} onChange={(e) => setF({ ...f, seats: Number(e.target.value) })} /></Field>
        </div>
        <Field label="Area"><Input list="areas" value={f.area} onChange={(e) => setF({ ...f, area: e.target.value })} /><datalist id="areas">{areas.map((a) => <option key={a} value={a} />)}</datalist></Field>
        <Field label="RFID card (optional)" hint="Tap the card on the reader with this field selected. Staff can then open this table by tapping the card on the POS."><Input value={f.rfidUid} onChange={(e) => setF({ ...f, rfidUid: e.target.value })} /></Field>
        <Toggle checked={f.isActive} onChange={(v) => setF({ ...f, isActive: v })} label="Table in use" />
      </div>
    </Modal>
  )
}

function BulkModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { token } = useAdmin()
  const { toast } = useUI()
  const [f, setF] = useState({ prefix: 'T', from: 1, to: 10, area: 'Main', seats: 4 })
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    try {
      const r = await api<{ created: number }>('/orders/tables/bulk', { body: f, token })
      toast(`${r.created} tables created`)
      onSaved()
    } catch (e) {
      toast((e as Error).message, 'error')
      setBusy(false)
    }
  }
  return (
    <Modal open onClose={onClose} title="Add many tables" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save}>Create {Math.max(0, f.to - f.from + 1)} tables</Button></>}>
      <div className="grid grid-cols-3 gap-3">
        <Field label="Prefix"><Input value={f.prefix} onChange={(e) => setF({ ...f, prefix: e.target.value })} /></Field>
        <Field label="From"><Input type="number" min={1} value={f.from} onChange={(e) => setF({ ...f, from: Number(e.target.value) })} /></Field>
        <Field label="To"><Input type="number" min={1} value={f.to} onChange={(e) => setF({ ...f, to: Number(e.target.value) })} /></Field>
        <Field label="Area" className="col-span-2"><Input value={f.area} onChange={(e) => setF({ ...f, area: e.target.value })} /></Field>
        <Field label="Seats"><Input type="number" min={1} value={f.seats} onChange={(e) => setF({ ...f, seats: Number(e.target.value) })} /></Field>
      </div>
      <p className="mt-3 text-sm text-muted">Creates {f.prefix}{f.from} … {f.prefix}{f.to}.</p>
    </Modal>
  )
}
