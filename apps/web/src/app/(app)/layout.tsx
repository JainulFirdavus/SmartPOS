import type { Metadata, Viewport } from 'next'
import { Plus_Jakarta_Sans, Sora } from 'next/font/google'
import '../../styles/app.css'
import { UIProvider } from '@/components/ui'

const ui = Plus_Jakarta_Sans({ subsets: ['latin'], variable: '--font-ui', display: 'swap' })
const heading = Sora({ subsets: ['latin'], variable: '--font-heading', display: 'swap' })

export const metadata: Metadata = {
  title: { default: 'Smart POS Cloud — restaurant POS, QR ordering & kiosk', template: '%s · Smart POS Cloud' },
  description: 'One web-based system for your restaurant: point of sale, QR table ordering, self-ordering kiosk, kitchen display and reports.',
}
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#f97316' }

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="brand" className={`${ui.variable} ${heading.variable}`} suppressHydrationWarning>
      <body>
        <UIProvider>{children}</UIProvider>
      </body>
    </html>
  )
}
