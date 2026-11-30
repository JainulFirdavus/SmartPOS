'use client'

import { Badge, Card, PageHeader, Spinner, Table } from '@/components/ui'
import { useData } from '@/lib/hooks'
import { ago } from '@/lib/format'
import { useSuper } from '../session'

export default function SuperDevices() {
  const { token } = useSuper()
  const { data } = useData<any[]>('/identity/super/devices', token, { interval: 30000 })
  return (
    <>
      <PageHeader title="All devices" subtitle="Paired POS terminals, kiosks, kitchen and customer displays across every restaurant." />
      <Card padded={false}>{!data ? <Spinner /> : <Table head={['Device', 'Type', 'Restaurant', 'Outlet', 'Last seen', 'Status']}>{data.map((d) => { const online = d.lastSeenAt && Date.now() - new Date(d.lastSeenAt).getTime() < 600000; return <tr key={d.id}><td className="font-semibold">{d.name}</td><td>{d.type}</td><td>{d.merchantName}</td><td>{d.outletName}</td><td><span className="flex items-center gap-2"><span className={`size-2 rounded-full ${online ? 'bg-success' : 'bg-faint'}`} />{d.lastSeenAt ? ago(d.lastSeenAt) : 'never'}</span></td><td><Badge tone={d.isActive ? 'success' : 'neutral'}>{d.isActive ? 'active' : 'off'}</Badge></td></tr> })}</Table>}</Card>
    </>
  )
}
