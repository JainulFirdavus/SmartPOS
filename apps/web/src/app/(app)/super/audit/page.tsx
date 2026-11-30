'use client'

import { Card, PageHeader, Spinner, Table } from '@/components/ui'
import { useData } from '@/lib/hooks'
import { dateTime } from '@/lib/format'
import { useSuper } from '../session'

export default function SuperAudit() {
  const { token } = useSuper()
  const { data } = useData<any[]>('/identity/super/audit?limit=500', token)
  return (
    <>
      <PageHeader title="Audit log" subtitle="Platform-wide: sign-ins, support sessions, plan changes, payments, voids and deletions." />
      <Card padded={false}>{!data ? <Spinner /> : <Table head={['When', 'Restaurant', 'Who', 'Action', 'Target']}>{data.map((a) => <tr key={a.id}><td className="whitespace-nowrap text-muted">{dateTime(a.createdAt)}</td><td>{a.merchantName ?? 'Platform'}</td><td className="font-semibold">{a.actorName}</td><td>{a.action}</td><td className="max-w-sm truncate text-muted">{a.target}</td></tr>)}</Table>}</Card>
    </>
  )
}
