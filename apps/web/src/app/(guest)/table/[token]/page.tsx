import { redirect } from 'next/navigation'
import { serverApi } from '@/lib/server'
import Unavailable from '../../unavailable'

/** Link printed in table QR codes: /table/<table token> (old /q/ links redirect here) → the restaurant's ordering menu for that table. */
export default async function QrRedirect({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const r = await serverApi<{ restaurant: { slug: string } }>(`/orders/public/tables/${encodeURIComponent(token)}`)
  if (!r.ok) return <Unavailable title="QR code not valid" message={r.error} />
  redirect(`/menu/${r.data.restaurant.slug}/table/${token}`)
}
