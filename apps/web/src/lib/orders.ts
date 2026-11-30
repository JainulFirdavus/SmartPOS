export type Tone = 'warning' | 'info' | 'success' | 'neutral' | 'danger'
export const statusTone = (s: string): Tone => (({ pending: 'warning', accepted: 'info', preparing: 'info', ready: 'success', served: 'neutral', completed: 'neutral', rejected: 'danger', cancelled: 'danger' }) as Record<string, Tone>)[s] ?? 'neutral'
export const PAYMENT_LABEL: Record<string, string> = { cash: 'Cash', card: 'Card', qr: 'DuitNow QR', online: 'Online' }
