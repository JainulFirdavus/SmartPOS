import { formatMoney } from '@rp/common/money'

export const money = (amount: number | string | null | undefined, currency = 'MYR') => formatMoney(Number(amount) || 0, currency)

export const dateTime = (d: string | Date | null | undefined) => (d ? new Date(d).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '—')
export const date = (d: string | Date | null | undefined) => (d ? new Date(d).toLocaleDateString('en-GB', { dateStyle: 'medium' }) : '—')
export const time = (d: string | Date | null | undefined) => (d ? new Date(d).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '—')

export function ago(d: string | Date | null | undefined) {
  if (!d) return '—'
  const s = Math.max(0, Math.round((Date.now() - new Date(d).getTime()) / 1000))
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  return `${Math.floor(s / 86400)} d ago`
}

export const minutesSince = (d: string | Date) => Math.max(0, Math.floor((Date.now() - new Date(d).getTime()) / 60000))

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

export const BRAND = {
  name: process.env.NEXT_PUBLIC_BRAND_NAME || 'Smart POS',
  suffix: 'Cloud',
}
