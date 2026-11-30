'use client'

import { useCallback, useEffect, useState } from 'react'
import { ChefHat, Clock, Lock, Monitor, MonitorSmartphone, Plus, ScreenShare, Smartphone, Tablet, Trash2, Tv } from 'lucide-react'
import { DEVICE_TYPES, LIMIT_LABELS, type DeviceType, type Limits } from '@rp/common/features'
import { Badge, Button, Card, EmptyState, Field, IconButton, Input, Modal, PageHeader, Select, Spinner, Table, Toggle, useUI } from '@/components/ui'
import { api } from '@/lib/api'
import { useData } from '@/lib/hooks'
import { ago } from '@/lib/format'
import { useAdmin, useAdminEvents } from '../session'

const ICON: Record<DeviceType, typeof Monitor> = { POS: Monitor, MOBILE_POS: Smartphone, KIOSK: Tablet, KDS: ChefHat, ODS: Tv, DISPLAY: ScreenShare }
type Device = { id: string; type: DeviceType; name: string; outletName: string; isActive: boolean; pairedAt: string; lastSeenAt: string | null; userAgent: string | null }
type Code = { code: string; type: DeviceType; name: string; expiresAt: string }

export default function DevicesPage() {
  const { token, ent, has, me } = useAdmin()
  const { toast, confirm } = useUI()
  const { data, loading, reload } = useData<{ devices: Device[]; pendingCodes: Code[]; usage: Record<string, number> }>('/identity/devices', token)
  useAdminEvents(['device.changed'], useCallback(() => void reload(), [reload]))
  const [adding, setAdding] = useState(false)
  const [code, setCode] = useState<Code | null>(null)

  const limit = (k: keyof Limits) => (ent.limits[k] === -1 ? '∞' : ent.limits[k])
  return (
    <>
      <PageHeader title="Devices" subtitle="Turn any tablet, phone, PC or TV into a POS, kiosk, kitchen display or customer display. Open the web app on it, choose “Pair this device” and enter a code from here."
        actions={<Button icon={<Plus className="size-4" />} onClick={() => setAdding(true)}>Add device</Button>} />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        {(['pos_terminals', 'kiosks', 'kds_screens'] as const).map((k) => (
          <Card key={k} className="!p-4">
            <div className="text-xs font-semibold uppercase tracking-wide text-muted">{LIMIT_LABELS[k]}</div>
            <div className="mt-1 font-display text-2xl font-extrabold">{data?.usage[k] ?? 0} <span className="text-base text-muted">/ {limit(k)}</span></div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full bg-primary" style={{ width: `${ent.limits[k] === -1 ? 10 : Math.min(100, ((data?.usage[k] ?? 0) / Math.max(1, ent.limits[k])) * 100)}%` }} /></div>
          </Card>
        ))}
      </div>
      {data?.pendingCodes?.length ? (
        <Card className="mb-6 border-primary/30 bg-primary-soft/40">
          <div className="mb-2 text-sm font-bold">Waiting to be paired</div>
          <div className="flex flex-wrap gap-3">{data.pendingCodes.map((c) => <button key={c.code} onClick={() => setCode(c)} className="rounded-2xl border border-line bg-surface px-4 py-2 text-left"><div className="font-display text-xl font-extrabold tracking-[.2em]">{c.code}</div><div className="text-xs text-muted">{c.name} · {c.type}</div></button>)}</div>
        </Card>
      ) : null}
      <Card padded={false}>
        {loading && !data ? <Spinner /> : data?.devices.length ? (
          <Table head={['Device', 'Type', 'Outlet', 'Last seen', 'Active', '']}>
            {data.devices.map((d) => {
              const Icon = ICON[d.type]
              const online = d.lastSeenAt && Date.now() - new Date(d.lastSeenAt).getTime() < 10 * 60000
              return (
                <tr key={d.id}>
                  <td><div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-xl bg-primary-soft text-primary-deep"><Icon className="size-5" /></span><div><div className="font-semibold">{d.name}</div><div className="max-w-56 truncate text-xs text-muted">{d.userAgent?.replace(/^Mozilla\/5.0 /, '') ?? '—'}</div></div></div></td>
                  <td>{DEVICE_TYPES.find((t) => t.type === d.type)?.label}</td>
                  <td>{d.outletName}</td>
                  <td><span className="flex items-center gap-1.5 text-sm"><span className={`size-2 rounded-full ${online ? 'bg-success' : 'bg-faint'}`} />{d.lastSeenAt ? ago(d.lastSeenAt) : 'never'}</span></td>
                  <td><Toggle checked={d.isActive} onChange={async (v) => { try { await api(`/identity/devices/${d.id}`, { method: 'PUT', body: { isActive: v }, token }); void reload() } catch (e) { toast((e as Error).message, 'error') } }} /></td>
                  <td className="text-right"><IconButton label="Remove" onClick={async () => { if (await confirm({ title: `Remove ${d.name}?`, message: 'The screen is signed out and needs a new code to pair again.', danger: true, confirmLabel: 'Remove' })) { await api(`/identity/devices/${d.id}`, { method: 'DELETE', token }); void reload() } }}><Trash2 className="size-4" /></IconButton></td>
                </tr>
              )
            })}
          </Table>
        ) : <EmptyState icon={<MonitorSmartphone className="size-6" />} title="No devices paired yet" action={<Button onClick={() => setAdding(true)}>Pair your first POS</Button>}>Pair the counter PC as a POS, a tablet as the kiosk and the kitchen TV as the KDS.</EmptyState>}
      </Card>
      {adding && <AddDevice outlets={me.outlets} has={has} onClose={() => setAdding(false)} onCreated={(c) => { setAdding(false); setCode(c); void reload() }} />}
      {code && <CodeModal code={code} onClose={() => { setCode(null); void reload() }} />}
    </>
  )
}

function AddDevice({ outlets, has, onClose, onCreated }: { outlets: { id: string; name: string }[]; has: (f: any) => boolean; onClose: () => void; onCreated: (c: Code) => void }) {
  const { token } = useAdmin()
  const { toast } = useUI()
  const [type, setType] = useState<DeviceType>('POS')
  const [name, setName] = useState('Counter 1')
  const [outletId, setOutletId] = useState(outlets[0]?.id ?? '')
  const [busy, setBusy] = useState(false)
  useEffect(() => { setName({ POS: 'Counter 1', MOBILE_POS: 'Waiter phone', KIOSK: 'Kiosk 1', KDS: 'Kitchen', ODS: 'Pickup screen', DISPLAY: 'Customer display' }[type]) }, [type])
  const create = async () => {
    setBusy(true)
    try {
      onCreated(await api<Code>('/identity/pairing-codes', { body: { type, name, outletId }, token }))
    } catch (e) {
      toast((e as Error).message, 'error')
      setBusy(false)
    }
  }
  return (
    <Modal open onClose={onClose} size="lg" title="Add a device" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={create} disabled={!has(DEVICE_TYPES.find((d) => d.type === type)!.feature)}>Get pairing code</Button></>}>
      <div className="grid gap-3 sm:grid-cols-3">
        {DEVICE_TYPES.map((d) => {
          const Icon = ICON[d.type]
          const locked = !has(d.feature)
          return (
            <button key={d.type} type="button" onClick={() => setType(d.type)} className={`relative rounded-2xl border-2 p-4 text-left transition ${type === d.type ? 'border-primary bg-primary-soft' : 'border-line hover:bg-surface-2'}`}>
              {locked && <Lock className="absolute right-3 top-3 size-4 text-faint" />}
              <Icon className="size-6 text-primary" />
              <div className="mt-2 text-sm font-bold">{d.label}</div>
              <div className="text-xs text-muted">{locked ? 'Upgrade to use' : d.path}</div>
            </button>
          )
        })}
      </div>
      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Outlet"><Select value={outletId} onChange={(e) => setOutletId(e.target.value)}>{outlets.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</Select></Field>
      </div>
    </Modal>
  )
}

function CodeModal({ code, onClose }: { code: Code; onClose: () => void }) {
  const [origin, setOrigin] = useState('')
  const [left, setLeft] = useState(0)
  useEffect(() => {
    setOrigin(window.location.origin)
    const tick = () => setLeft(Math.max(0, Math.floor((new Date(code.expiresAt).getTime() - Date.now()) / 1000)))
    tick()
    const t = setInterval(tick, 1000)
    return () => clearInterval(t)
  }, [code.expiresAt])
  return (
    <Modal open onClose={onClose} title={`Pair “${code.name}”`} size="sm" footer={<Button onClick={onClose}>Done</Button>}>
      <ol className="grid gap-2 text-sm text-muted">
        <li>1. On the device, open <b className="text-ink">{origin}/pair</b></li>
        <li>2. Type this code:</li>
      </ol>
      <div className="my-4 rounded-3xl bg-surface-2 py-6 text-center font-display text-5xl font-extrabold tracking-[.25em]">{code.code}</div>
      <div className="flex items-center justify-center gap-2 text-sm text-muted"><Clock className="size-4" />{left > 0 ? `Expires in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : <Badge tone="danger">Expired — create a new one</Badge>}</div>
    </Modal>
  )
}
