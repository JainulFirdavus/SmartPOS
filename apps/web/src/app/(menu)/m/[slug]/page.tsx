import type { Metadata } from 'next'
import MenuExperience, { type OrderMenu } from '@/modules/menu/MenuExperience'
import { serverApi } from '@/lib/server'
import Unavailable from '../../unavailable'

type Props = { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params
  const r = await serverApi<OrderMenu>(`/catalog/public/menu/${encodeURIComponent(slug)}`)
  return r.ok ? { title: `${r.data.name} — Menu`, description: r.data.description ?? undefined } : { title: 'Menu' }
}

/** Read-only digital menu (MenuLister). */
export default async function MenuPage({ params }: Props) {
  const { slug } = await params
  const r = await serverApi<OrderMenu>(`/catalog/public/menu/${encodeURIComponent(slug)}`)
  if (!r.ok) return <Unavailable title="Menu unavailable" message={r.error} />
  return <MenuExperience menu={r.data} />
}
