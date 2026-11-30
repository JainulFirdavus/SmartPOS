'use client'

import { useState } from 'react'
import { ArrowDown, ArrowUp, Check, ChefHat, Flame, LayoutGrid, List, MonitorPlay, Plus, Trash2 } from 'lucide-react'
import { CHANNEL_LABELS, DISPLAY_GRIDS, KDS_DEFAULTS, ORDER_TYPE_LABELS, kdsColor, kdsSettings, kdsStation, stationKey, textOn, type Channel, type DisplayView, type KdsSettings, type KdsStation, type OrderType } from '@rp/common/features'
import { Button, Card, CardHeader, Field, IconButton, Input, Segmented, Toggle, useUI } from '@/components/ui'
import { cx } from '@/lib/format'
import { useData } from '@/lib/hooks'
import { useAdmin } from '../session'

const PALETTE = ['#dc2626', '#ea580c', '#ca8a04', '#16a34a', '#0891b2', '#2563eb', '#7c3aed', '#db2777', '#475569']

const ColorInput = ({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) => (
  <input type="color" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="h-11 w-14 shrink-0 cursor-pointer rounded-xl border border-line bg-surface p-1" />
)

/** Settings → Kitchen display: stations (with colours), how tickets are coloured, and how cooks tap items. */
export function KdsSettingsTab({ value, onChange }: { value: Partial<KdsSettings> | undefined; onChange: (v: KdsSettings) => void }) {
  const { token } = useAdmin()
  const { confirm } = useUI()
  const kds = kdsSettings(value)
  const setKds = (k: Partial<KdsSettings>) => onChange({ ...kds, ...k })
  const { data: menu } = useData<any>('/catalog/admin/menu', token)
  const dishCount = (key: string) => (menu?.categories ?? []).reduce((n: number, c: any) => n + c.items.filter((i: any) => (i.station || 'kitchen') === key).length, 0)
  const [newName, setNewName] = useState('')

  const setStation = (idx: number, patch: Partial<KdsStation>) => setKds({ stations: kds.stations.map((s, i) => (i === idx ? { ...s, ...patch } : s)) })
  const move = (idx: number, dir: -1 | 1) => {
    const list = [...kds.stations]
    const [s] = list.splice(idx, 1)
    list.splice(idx + dir, 0, s)
    setKds({ stations: list })
  }
  const remove = async (idx: number) => {
    const s = kds.stations[idx]
    const n = dishCount(s.key)
    if (n && !(await confirm({ title: `Remove ${s.name}?`, message: `${n} dish${n === 1 ? '' : 'es'} still use this station. They keep showing on the kitchen display (in grey, under “All”) until you move them to another station in Menu & dishes.`, danger: true, confirmLabel: 'Remove' }))) return
    setKds({ stations: kds.stations.filter((_, i) => i !== idx) })
  }
  const add = () => {
    const name = newName.trim()
    if (!name) return
    let key = stationKey(name)
    for (let i = 2; kds.stations.some((s) => s.key === key); i++) key = `${stationKey(name).slice(0, 27)}-${i}`
    setKds({ stations: [...kds.stations, { key, name, color: PALETTE[kds.stations.length % PALETTE.length] }] })
    setNewName('')
  }

  const swatch = (label: string, v: string, set: (v: string) => void) => (
    <Field key={label} label={label}><div className="flex gap-2"><ColorInput label={label} value={v} onChange={set} /><Input value={v} onChange={(e) => set(e.target.value)} /></div></Field>
  )
  const s0 = kds.stations[0]?.key ?? 'kitchen'
  const s1 = kds.stations[1]?.key ?? s0
  const samples: { number: string; type: OrderType; channel: Channel; where: string; items: { qty: number; name: string; station: string; state: 'wait' | 'cook' | 'done' }[] }[] = [
    { number: 'A012', type: 'dine_in', channel: 'POS', where: 'Table 4', items: [{ qty: 2, name: 'Nasi lemak', station: s0, state: 'done' }, { qty: 1, name: 'Teh tarik', station: s1, state: 'cook' }] },
    { number: 'Q007', type: 'takeaway', channel: 'QR', where: 'Takeaway', items: [{ qty: 1, name: 'Mee goreng', station: s0, state: 'cook' }, { qty: 2, name: 'Kopi ais', station: s1, state: 'wait' }] },
  ]

  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <Card>
        <CardHeader title="Kitchen display screen" subtitle="Layout of tickets and whether cooks see if the bill is paid. Applied live." icon={<ChefHat className="size-5" />} />
        <div className="grid gap-5">
          <Toggle checked={kds.showPayment} onChange={(v) => setKds({ showPayment: v })} label="Show paid / not paid on tickets" description="A green PAID or red NOT PAID badge on every ticket. It turns green the moment the cashier takes payment." />
          <ViewPicker value={kds.kdsView} onChange={(v) => setKds({ kdsView: v })} which="kds" />
        </div>
      </Card>
      <Card>
        <CardHeader title="Order display (pickup screen)" subtitle="How the Preparing and Ready numbers are shown to guests." icon={<MonitorPlay className="size-5" />} />
        <div className="grid gap-5">
          <Toggle checked={kds.odsShowPayment} onChange={(v) => setKds({ odsShowPayment: v })} label="Show “Pay at counter” for unpaid orders" description="Guests see Paid or Pay at counter next to their number." />
          <ViewPicker value={kds.odsView} onChange={(v) => setKds({ odsView: v })} which="ods" />
        </div>
      </Card>
      <Card>
        <CardHeader title="Kitchen stations" subtitle="Each station is a tab on the kitchen display, so every cook sees only their own dishes. Pick which station a dish goes to in Menu & dishes." />
        <div className="grid gap-2">
          {kds.stations.map((s, i) => (
            <div key={s.key} className="flex items-center gap-2 rounded-2xl border border-line p-2">
              <ColorInput label={`${s.name} colour`} value={s.color} onChange={(v) => setStation(i, { color: v })} />
              <div className="min-w-0 flex-1">
                <Input value={s.name} maxLength={30} onChange={(e) => setStation(i, { name: e.target.value })} aria-label="Station name" />
                <div className="mt-1 px-1 text-xs text-muted">{menu ? `${dishCount(s.key)} dish${dishCount(s.key) === 1 ? '' : 'es'}` : '…'}</div>
              </div>
              <IconButton label="Move up" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp className="size-4" /></IconButton>
              <IconButton label="Move down" disabled={i === kds.stations.length - 1} onClick={() => move(i, 1)}><ArrowDown className="size-4" /></IconButton>
              <IconButton label="Remove" disabled={kds.stations.length <= 1} onClick={() => void remove(i)}><Trash2 className="size-4" /></IconButton>
            </div>
          ))}
          <div className="mt-2 flex gap-2">
            <Input placeholder="New station, e.g. Noodles, Tandoor, Juice bar" value={newName} maxLength={30} onChange={(e) => setNewName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add() } }} />
            <Button variant="secondary" icon={<Plus className="size-4" />} disabled={!newName.trim() || kds.stations.length >= 20} onClick={add}>Add</Button>
          </div>
          <p className="text-xs text-muted">Remember to press <b>Save changes</b> at the top.</p>
        </div>
      </Card>

      <Card>
        <CardHeader title="Ticket colours" subtitle="Colour tickets so cooks can tell orders apart at a glance. Applied live on every kitchen display." />
        <div className="grid gap-5">
          <Field label="Colour by"><Segmented value={kds.colorBy} onChange={(v) => setKds({ colorBy: v })} options={[{ value: 'station', label: 'Kitchen station' }, { value: 'type', label: 'Order type' }, { value: 'channel', label: 'Where it came from' }, { value: 'off', label: 'Off' }]} /></Field>
          {kds.colorBy === 'station' && <p className="text-sm text-muted">Every dish gets its station’s colour (set on the left), so each cook spots their own items even on the “All” screen.</p>}
          {kds.colorBy === 'type' && <div className="grid gap-4 sm:grid-cols-3">{(Object.keys(ORDER_TYPE_LABELS) as OrderType[]).map((k) => swatch(ORDER_TYPE_LABELS[k], kds.types[k], (v) => setKds({ types: { ...kds.types, [k]: v } })))}</div>}
          {kds.colorBy === 'channel' && <div className="grid gap-4 sm:grid-cols-2">{(Object.keys(CHANNEL_LABELS) as Channel[]).map((k) => swatch(CHANNEL_LABELS[k], kds.channels[k], (v) => setKds({ channels: { ...kds.channels, [k]: v } })))}</div>}
          {(kds.colorBy === 'type' || kds.colorBy === 'channel') && <div><Button size="sm" variant="ghost" onClick={() => setKds(kds.colorBy === 'type' ? { types: KDS_DEFAULTS.types } : { channels: KDS_DEFAULTS.channels })}>Reset to default colours</Button></div>}
          <Field label="Tapping a dish on the kitchen display">
            <Segmented value={kds.itemFlow} onChange={(v) => setKds({ itemFlow: v })} options={[{ value: 'start_done', label: 'Start, then done' }, { value: 'done_only', label: 'Done in one tap' }]} />
          </Field>
          <p className="-mt-3 text-xs text-muted">{kds.itemFlow === 'start_done' ? 'First tap starts the dish’s own timer, second tap marks it done. Waiting time and cooking time are both recorded.' : 'One tap marks a dish done. Its time is counted from when the kitchen received the order.'} Every ticket shows a live clock; it turns amber after 10 minutes and red after 20. See the results in Reports → Kitchen times.</p>
        </div>
      </Card>

      <Card className="xl:col-span-2">
        <CardHeader title="Preview" subtitle="How tickets look on the kitchen display" />
        <div className="flex flex-wrap gap-4">
          {samples.map((t) => {
            const c = kdsColor(kds, t)
            const here = [...new Set(t.items.map((i) => i.station))].map((k) => kdsStation(kds, k))
            return (
              <div key={t.number} className="w-72 overflow-hidden rounded-3xl border-2 border-line bg-surface">
                {c && <div className="flex justify-between px-4 py-1.5 text-sm font-extrabold uppercase tracking-wide" style={{ background: c, color: textOn(c) }}><span>{kds.colorBy === 'channel' ? CHANNEL_LABELS[t.channel] : ORDER_TYPE_LABELS[t.type]}</span><span className="opacity-80">{kds.colorBy === 'channel' ? ORDER_TYPE_LABELS[t.type] : CHANNEL_LABELS[t.channel]}</span></div>}
                {kds.colorBy === 'station' && <div className="flex text-xs font-extrabold uppercase tracking-wide">{here.map((s) => <span key={s.key} className="flex-1 truncate px-3 py-1.5 text-center" style={{ background: s.color, color: textOn(s.color) }}>{s.name}</span>)}</div>}
                <div className="flex justify-between border-b border-line/60 p-4"><div><div className="font-display text-2xl font-extrabold">#{t.number}</div><div className="text-xs font-semibold text-muted">{t.where}</div></div><div className="font-display text-xl font-extrabold tabular">6:42</div></div>
                <ul className="p-2">
                  {t.items.map((i) => {
                    const st = kdsStation(kds, i.station)
                    return (
                      <li key={i.name} className={`flex items-center gap-3 rounded-2xl py-2 pr-3 ${kds.colorBy === 'station' ? 'border-l-[6px] pl-2.5' : 'pl-3'} ${i.state === 'cook' ? 'bg-primary-soft/60' : ''}`} style={kds.colorBy === 'station' ? { borderLeftColor: st.color } : undefined}>
                        <b className={`font-display text-xl ${i.state === 'done' ? 'opacity-40' : ''}`}>{i.qty}</b>
                        <span className={`flex-1 font-bold ${i.state === 'done' ? 'line-through opacity-40' : ''}`}>{i.name}</span>
                        {i.state === 'done' ? <span className="flex items-center gap-1 text-xs font-bold text-success"><Check className="size-4" />4:10</span> : i.state === 'cook' ? <span className="flex items-center gap-1 text-xs font-extrabold text-primary"><Flame className="size-3.5" />2:05</span> : <span className="text-xs font-bold text-muted">6:42</span>}
                      </li>
                    )
                  })}
                </ul>
              </div>
            )
          })}
        </div>
      </Card>
    </div>
  )
}

/** Grid or list, plus three sizes, with a small picture of each. */
function ViewPicker({ value, onChange, which }: { value: DisplayView; onChange: (v: DisplayView) => void; which: 'kds' | 'ods' }) {
  const cells = { compact: which === 'kds' ? 6 : 8, standard: which === 'kds' ? 4 : 6, large: which === 'kds' ? 2 : 3 }
  const cols = { compact: which === 'kds' ? 3 : 4, standard: 2, large: which === 'kds' ? 1 : 2 }
  return (
    <div className="grid gap-4">
      <Field label="Layout"><Segmented value={value.layout} onChange={(layout) => onChange({ ...value, layout })} options={[{ value: 'grid', label: <span className="flex items-center gap-1.5"><LayoutGrid className="size-4" />Grid</span> }, { value: 'list', label: <span className="flex items-center gap-1.5"><List className="size-4" />List</span> }]} /></Field>
      <div>
        <div className="mb-2 text-sm font-semibold">{value.layout === 'grid' ? 'Grid size' : 'Text size'}</div>
        <div className="grid grid-cols-3 gap-3">
          {DISPLAY_GRIDS.map((g) => (
            <button key={g.value} type="button" onClick={() => onChange({ ...value, grid: g.value })} className={cx('relative rounded-2xl border-2 p-3 text-left transition', value.grid === g.value ? 'border-primary bg-primary-soft' : 'border-line hover:bg-surface-2')}>
              {value.grid === g.value && <Check className="absolute right-2 top-2 size-4 text-primary" />}
              <div className="mb-2 h-16 rounded-xl bg-[#09090b] p-1.5">
                {value.layout === 'grid'
                  ? <div className="grid h-full gap-1" style={{ gridTemplateColumns: `repeat(${cols[g.value]}, 1fr)` }}>{Array.from({ length: cells[g.value] }).map((_, i) => <span key={i} className={cx('rounded', i % 3 === 0 ? 'bg-warning/80' : 'bg-zinc-600')} />)}</div>
                  : <div className="grid h-full gap-1" style={{ gridTemplateRows: `repeat(${g.value === 'compact' ? 4 : g.value === 'standard' ? 3 : 2}, 1fr)` }}>{Array.from({ length: g.value === 'compact' ? 4 : g.value === 'standard' ? 3 : 2 }).map((_, i) => <span key={i} className="flex items-center gap-1 rounded bg-zinc-600 px-1"><span className="h-1/2 w-3 rounded-sm bg-warning/80" /><span className="h-1 flex-1 rounded bg-zinc-400" /></span>)}</div>}
              </div>
              <div className="text-sm font-bold">{g.label}</div>
              <div className="text-xs text-muted">{which === 'kds' ? g.kds : g.ods}</div>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
