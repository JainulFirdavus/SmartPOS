import { Inter, Nunito, Playfair_Display, Poppins } from 'next/font/google'
import type { KioskLayout } from '@rp/common/features'

// Extra kiosk fonts (Settings → Kiosk screen → Font). Only pages that use them download them.
const inter = Inter({ subsets: ['latin'], variable: '--k-inter', display: 'swap' })
const nunito = Nunito({ subsets: ['latin'], variable: '--k-nunito', display: 'swap' })
const playfair = Playfair_Display({ subsets: ['latin'], variable: '--k-playfair', display: 'swap' })
const poppins = Poppins({ subsets: ['latin'], weight: ['400', '500', '600', '700', '800'], variable: '--k-poppins', display: 'swap' })

export const kioskFontVars = `${inter.variable} ${nunito.variable} ${playfair.variable} ${poppins.variable}`

/** Body (--font-ui) and heading (--font-heading) fonts per choice; 'brand' keeps the app's own fonts. */
export const KIOSK_FONTS: Record<KioskLayout['font'], { label: string; ui?: string; heading?: string }> = {
  brand: { label: 'Brand (Sora & Jakarta)' },
  modern: { label: 'Modern (Inter)', ui: 'var(--k-inter)', heading: 'var(--k-inter)' },
  rounded: { label: 'Friendly (Nunito)', ui: 'var(--k-nunito)', heading: 'var(--k-nunito)' },
  elegant: { label: 'Elegant (Playfair)', heading: 'var(--k-playfair)' },
  bold: { label: 'Bold (Poppins)', ui: 'var(--k-poppins)', heading: 'var(--k-poppins)' },
}
