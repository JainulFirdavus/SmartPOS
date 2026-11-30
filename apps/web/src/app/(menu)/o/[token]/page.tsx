import OrderTracker from './tracker'

export const metadata = { title: 'Your order' }

export default async function OrderPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  return <OrderTracker token={token} />
}
