import type { Metadata, Viewport } from 'next'
import { DM_Sans, Manrope } from 'next/font/google'
import '../../styles/menu-browse.css'
import '../../styles/menu-classic.css'
import '../../styles/menu-graphic.css'
import '../../styles/menu-aurora.css'
import '../../styles/food-labels.css'
import '../../styles/menu-order.css'

// Guest-facing pages keep MenuLister's exact look, so they use their own root layout without the portal styles.
const sans = DM_Sans({ subsets: ['latin'], variable: '--font-sans', display: 'swap' })
const display = Manrope({ subsets: ['latin'], variable: '--font-display', display: 'swap' })

export const metadata: Metadata = { title: 'Menu', description: 'Browse the menu and order from your table' }
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#f6f5f1' }

export default function MenuLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${display.variable}`}>
      <body style={{ margin: 0 }}>{children}</body>
    </html>
  )
}
