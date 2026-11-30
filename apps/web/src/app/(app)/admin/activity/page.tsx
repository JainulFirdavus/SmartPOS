'use client'

import { ShieldCheck } from 'lucide-react'
import { Badge, Card, EmptyState, PageHeader, Spinner, Table } from '@/components/ui'
import { useData } from '@/lib/hooks'
import { dateTime } from '@/lib/format'
import { useAdmin } from '../session'

const tone = (a: string) => (/void|cancel|delete|removed|suspend/.test(a) ? 'danger' : /login/.test(a) ? 'neutral' : /created|paired|payment/.test(a) ? 'success' : 'info')

export default function Activity() {
  const { token } = useAdmin()
  const { data, loading } = useData<any[]>('/identity/audit?limit=300', token)
  return (
    <>
      <PageHeader title="Activity log" subtitle="Who did what and when: sign-ins, voids, cancelled bills, staff and device changes, plan changes." />
      <Card padded={false}>
        {loading && !data ? <Spinner /> : data?.length ? (
          <Table head={['When', 'Who', 'What', 'Details']}>
            {data.map((a) => (
              <tr key={a.id}>
                <td className="whitespace-nowrap text-muted">{dateTime(a.createdAt)}</td>
                <td className="font-semibold">{a.actorName}</td>
                <td><Badge tone={tone(a.action) as never}>{a.action.replace(/[._]/g, ' ')}</Badge></td>
                <td className="max-w-md truncate text-sm text-muted">{a.target}{a.meta?.reason ? ` — ${a.meta.reason}` : ''}</td>
              </tr>
            ))}
          </Table>
        ) : <EmptyState icon={<ShieldCheck className="size-6" />} title="No activity yet" />}
      </Card>
    </>
  )
}
