'use client'

import { useCallback, useState } from 'react'
import { FileText, Printer, Search } from 'lucide-react'
import { Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, Segmented, Spinner, Table, Textarea, useUI } from '@/components/ui'
import { Receipt, type InvoiceView, type StoreView } from '@/components/receipt'
import { api } from '@/lib/api'
import { useData } from '@/lib/hooks'
import { dateTime, money } from '@/lib/format'
import { PAYMENT_LABEL } from '@/lib/orders'
import { printBrowser } from '@/lib/printing'
import { useAdmin, useAdminEvents } from '../session'
import { BranchPicker, withBranch } from '../branch'

const RANGES = { today: 0, '7d': 7, '30d': 30 } as const

export default function InvoicesPage() {
  const { token, currency, branch, branchQs, multiBranch, outletName } = useAdmin()
  const showBranch = multiBranch && !branch
  const [range, setRange] = useState<keyof typeof RANGES>('today')
  const [q, setQ] = useState('')
  const from = new Date()
  from.setHours(0, 0, 0, 0)
  from.setDate(from.getDate() - RANGES[range])
  const { data, loading, reload } = useData<(InvoiceView & { outletId?: string })[]>(withBranch(`/orders/invoices?from=${encodeURIComponent(from.toISOString())}&q=${encodeURIComponent(q)}`, branchQs), token)
  useAdminEvents(['invoice.*'], useCallback(() => void reload(), [reload]))
  const [open, setOpen] = useState<string | null>(null)
  const paid = (data ?? []).filter((i) => i.status === 'paid')
  return (
    <>
      <PageHeader title="Invoices" subtitle="Every paid bill with its receipt. Managers can void a bill with a reason — it is kept in the audit trail."
        actions={<><BranchPicker /><Segmented value={range} onChange={setRange} size="sm" options={[{ value: 'today', label: 'Today' }, { value: '7d', label: '7 days' }, { value: '30d', label: '30 days' }]} /></>} />
      <Card padded={false}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4">
          <div className="text-sm"><b>{paid.length}</b> paid · <b>{money(paid.reduce((s, i) => s + Number(i.total), 0), currency)}</b></div>
          <div className="relative w-full sm:w-72"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" /><Input className="pl-9" placeholder="Invoice # or table" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        </div>
        {loading && !data ? <Spinner /> : data?.length ? (
          <Table head={['Invoice', ...(showBranch ? ['Branch'] : []), 'Date', 'Type', 'Cashier', 'Payment', 'Total', 'Status']}>
            {data.map((i) => (
              <tr key={i.id} className="cursor-pointer" onClick={() => setOpen(i.id)}>
                <td className="font-semibold">{i.number}</td>
                {showBranch && <td>{outletName(i.outletId)}</td>}
                <td className="whitespace-nowrap text-muted">{dateTime(i.createdAt)}</td>
                <td>{i.orderType === 'dine_in' ? `Dine-in ${i.tableName ?? ''}` : i.orderType === 'delivery' ? 'Delivery' : 'Takeaway'}</td>
                <td>{i.cashierName}</td>
                <td>{PAYMENT_LABEL[i.paymentMethod]}</td>
                <td className="font-bold tabular">{money(i.total, currency)}</td>
                <td><Badge tone={i.status === 'paid' ? 'success' : 'danger'}>{i.status}</Badge></td>
              </tr>
            ))}
          </Table>
        ) : <EmptyState icon={<FileText className="size-6" />} title="No invoices in this period" />}
      </Card>
      {open && <InvoiceModal id={open} onClose={() => setOpen(null)} onChanged={() => void reload()} />}
    </>
  )
}

function InvoiceModal({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const { token } = useAdmin()
  const { toast } = useUI()
  const { data, reload } = useData<{ invoice: InvoiceView; store: StoreView }>(`/orders/invoices/${id}`, token)
  const [voiding, setVoiding] = useState(false)
  const [reason, setReason] = useState('')
  const doVoid = async () => {
    try {
      await api(`/orders/invoices/${id}/void`, { body: { reason }, token })
      toast('Invoice voided')
      setVoiding(false)
      await reload()
      onChanged()
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }
  return (
    <Modal open onClose={onClose} title={data?.invoice.number ?? 'Invoice'} size="sm" footer={data && <>
      {data.invoice.status === 'paid' && <Button variant="ghost" className="mr-auto !text-danger" onClick={() => setVoiding(true)}>Void</Button>}
      <Button variant="secondary" icon={<Printer className="size-4" />} onClick={printBrowser}>Print</Button>
    </>}>
      {data ? <div className="bg-stone-100 -mx-6 -my-5 px-6 py-5"><Receipt invoice={data.invoice} store={data.store} /></div> : <Spinner />}
      <Modal open={voiding} onClose={() => setVoiding(false)} title="Void this invoice?" size="sm" footer={<><Button variant="secondary" onClick={() => setVoiding(false)}>Cancel</Button><Button variant="danger" disabled={reason.trim().length < 3} onClick={doVoid}>Void invoice</Button></>}>
        <Field label="Reason" hint="Saved in the activity log"><Textarea value={reason} onChange={(e) => setReason(e.target.value)} autoFocus /></Field>
      </Modal>
    </Modal>
  )
}
