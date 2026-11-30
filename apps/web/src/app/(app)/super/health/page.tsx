'use client'

import { Activity, Server } from 'lucide-react'
import { Badge, Card, CardHeader, PageHeader, Spinner } from '@/components/ui'
import { useData } from '@/lib/hooks'
import { useSuper } from '../session'

const ABOUT: Record<string, string> = {
  identity: 'Accounts, restaurants, staff, roles, devices, pairing, audit log',
  billing: 'Plans, add-ons, subscriptions, entitlements, payments, leads',
  catalog: 'Menus, dishes, options, promotions, images, stock',
  orders: 'Tables, orders, bills, payments, invoices, shifts, reports, loyalty',
  realtime: 'Live updates to every screen (socket.io)',
  print: 'Network printing, kitchen tickets, daily report emails',
}

export default function Health() {
  const { token } = useSuper()
  const { data, error } = useData<any>('/health', token, { interval: 10000 })
  return (
    <>
      <PageHeader title="System health" subtitle="The API gateway checks every microservice every 10 seconds." />
      {!data && !error ? <Spinner /> : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <Card><CardHeader title="API gateway" icon={<Activity className="size-5" />} /><Badge tone={data ? 'success' : 'danger'} dot>{data ? 'online' : 'unreachable'}</Badge></Card>
          {data?.services?.map((s: any) => (
            <Card key={s.service}>
              <CardHeader title={<span className="capitalize">{s.service} service</span>} subtitle={ABOUT[s.service]} icon={<Server className="size-5" />} />
              <div className="flex items-center justify-between"><Badge tone={s.ok ? 'success' : 'danger'} dot>{s.ok ? 'healthy' : 'down'}</Badge><span className="text-sm text-muted">{s.ms} ms</span></div>
            </Card>
          ))}
        </div>
      )}
    </>
  )
}
