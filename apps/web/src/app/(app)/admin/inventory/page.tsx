'use client'

import { useState } from 'react'
import { AlertTriangle, Boxes } from 'lucide-react'
import { Badge, Button, Card, EmptyState, Input, PageHeader, Spinner, Stat, Table, UpgradeNotice, useUI } from '@/components/ui'
import { api } from '@/lib/api'
import { useData } from '@/lib/hooks'
import { money } from '@/lib/format'
import { useAdmin } from '../session'

export default function Inventory() {
  const { token, has, currency } = useAdmin()
  const { toast } = useUI()
  const enabled = has('inventory')
  const { data, loading, reload } = useData<any[]>(enabled ? '/catalog/inventory' : null, token)
  const [adj, setAdj] = useState<Record<string, string>>({})
  if (!enabled) return <><PageHeader title="Inventory" /><UpgradeNotice feature="Inventory" message="Inventory Premium tracks stock for each dish, marks it sold out automatically at zero and warns you when it runs low." /></>
  const tracked = (data ?? []).filter((i) => i.trackStock)
  const low = tracked.filter((i) => i.stock <= i.lowStock)
  const apply = async (id: string, mode: 'adjust' | 'set') => {
    const v = Number(adj[id])
    if (!Number.isFinite(v) || (mode === 'adjust' && v === 0)) return
    try {
      await api(`/catalog/items/${id}/stock`, { method: 'PATCH', body: mode === 'set' ? { set: v } : { adjust: v }, token })
      setAdj((a) => ({ ...a, [id]: '' }))
      toast('Stock updated')
      void reload()
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }
  return (
    <>
      <PageHeader title="Inventory" subtitle="Stock counts for dishes you track. Orders take stock when accepted; voids and cancellations give it back." />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="Tracked dishes" value={tracked.length} icon={<Boxes className="size-5" />} />
        <Stat label="Low or out" value={low.length} icon={<AlertTriangle className="size-5" />} tone={low.length ? 'danger' : 'success'} />
        <Stat label="Stock value (cost)" value={money(tracked.reduce((s, i) => s + i.stock * Number(i.cost), 0), currency)} tone="info" />
      </div>
      <Card padded={false}>
        {loading && !data ? <Spinner /> : data?.length ? (
          <Table head={['Dish', 'Category', 'In stock', 'Low at', 'Adjust', '']}>
            {data.map((i) => (
              <tr key={i.id}>
                <td className="font-semibold">{i.name}{i.sku && <span className="ml-2 text-xs text-muted">{i.sku}</span>}</td>
                <td className="text-muted">{i.categoryName}</td>
                <td>{i.trackStock ? <Badge tone={i.stock <= 0 ? 'danger' : i.stock <= i.lowStock ? 'warning' : 'success'}>{i.stock}</Badge> : <span className="text-xs text-muted">not tracked</span>}</td>
                <td>{i.trackStock ? i.lowStock : '—'}</td>
                <td><Input className="!h-9 w-24" type="number" placeholder="+/-" value={adj[i.id] ?? ''} onChange={(e) => setAdj({ ...adj, [i.id]: e.target.value })} /></td>
                <td className="whitespace-nowrap text-right"><Button size="sm" variant="secondary" onClick={() => apply(i.id, 'adjust')}>Add / remove</Button> <Button size="sm" variant="ghost" onClick={() => apply(i.id, 'set')}>Set</Button></td>
              </tr>
            ))}
          </Table>
        ) : <EmptyState icon={<Boxes className="size-6" />} title="No dishes yet" />}
      </Card>
    </>
  )
}
