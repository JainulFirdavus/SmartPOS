/**
 * Product catalogue shared by every service and the web app (no Node imports).
 * Billing seeds its plans from DEFAULT_PLANS; the Super Admin can edit them afterwards.
 */

export type FeatureGroup = 'Point of Sale' | 'Ordering channels' | 'Kitchen & display' | 'Management' | 'Payments & integrations' | 'Marketing'

export type FeatureDef = { key: FeatureKey; label: string; group: FeatureGroup; description: string }

export const FEATURES = [
  { key: 'pos', label: 'Point of Sale', group: 'Point of Sale', description: 'Touch POS for dine-in, takeaway and delivery orders' },
  { key: 'menu', label: 'Menu management', group: 'Management', description: 'Categories, dishes, photos, modifiers and food labels' },
  { key: 'tables', label: 'Table management', group: 'Point of Sale', description: 'Table map, open bills, merge and transfer tables' },
  { key: 'invoices', label: 'Invoice management', group: 'Management', description: 'Numbered invoices, reprint and void with audit trail' },
  { key: 'offline_payments', label: 'Offline payments', group: 'Payments & integrations', description: 'Cash, card terminal and DuitNow QR recorded at the counter' },
  { key: 'preset_reports', label: 'Preset reports', group: 'Management', description: 'Daily sales, top items, payment and hourly reports' },
  { key: 'qr_menu_view', label: 'Digital QR menu', group: 'Ordering channels', description: 'Mobile menu customers open by scanning a QR code' },
  { key: 'qr_ordering', label: 'QR code ordering', group: 'Ordering channels', description: 'Guests order from their table; orders reach the POS instantly' },
  { key: 'online_payments', label: 'Online payments', group: 'Payments & integrations', description: 'Guests pay online from the QR menu (payment gateway required)' },
  { key: 'accounting_export', label: 'Accounting export', group: 'Payments & integrations', description: 'Excel/CSV exports ready for your accounting software' },
  { key: 'mobile_pos', label: 'Mobile POS', group: 'Point of Sale', description: 'Take orders and print receipts from a phone with a Bluetooth printer' },
  { key: 'customer_display', label: 'Customer display', group: 'Kitchen & display', description: 'Second screen showing the cart, totals and promotions' },
  { key: 'kiosk', label: 'Self-ordering kiosk', group: 'Ordering channels', description: 'Touch kiosk where guests order and get a queue number' },
  { key: 'kds', label: 'Kitchen Display System', group: 'Kitchen & display', description: 'Kitchen tickets by station with timers and bump' },
  { key: 'order_display', label: 'Order Display System', group: 'Kitchen & display', description: 'Pickup screen showing preparing and ready order numbers' },
  { key: 'multi_outlet', label: 'Multi-outlet', group: 'Management', description: 'Run several branches from one account' },
  { key: 'advanced_reports', label: 'Advanced reports', group: 'Management', description: 'Channel, staff, category and outlet comparisons with Excel export' },
  { key: 'delivery_integration', label: 'Delivery integration', group: 'Payments & integrations', description: 'Receive delivery platform orders on the POS (provider setup required)' },
  { key: 'crm', label: 'Customers & loyalty', group: 'Marketing', description: 'Customer list, visit history, loyalty points and feedback' },
  { key: 'inventory', label: 'Inventory', group: 'Management', description: 'Stock tracking, low-stock alerts and stock adjustments' },
] as const satisfies readonly { key: string; label: string; group: FeatureGroup; description: string }[]

export type FeatureKey = (typeof FEATURES)[number]['key']
export const FEATURE_KEYS = FEATURES.map((f) => f.key) as FeatureKey[]
export const featureLabel = (key: string) => FEATURES.find((f) => f.key === key)?.label ?? key

/** Numeric limits. -1 means unlimited. */
export type Limits = { pos_terminals: number; kiosks: number; kds_screens: number; outlets: number; staff: number }
export const LIMIT_LABELS: Record<keyof Limits, string> = {
  pos_terminals: 'POS terminals',
  kiosks: 'Kiosks',
  kds_screens: 'Kitchen / order display screens',
  outlets: 'Outlets',
  staff: 'Staff accounts',
}
export const UNLIMITED = -1

export type PlanDef = {
  code: string
  name: string
  tagline: string
  monthlyPrice: number
  yearlyPrice: number
  currency: string
  features: FeatureKey[]
  limits: Limits
  highlight: boolean
  sortOrder: number
}

const LITE: FeatureKey[] = ['pos', 'menu', 'tables', 'invoices', 'offline_payments', 'preset_reports', 'qr_menu_view']
const STANDARD: FeatureKey[] = [...LITE, 'qr_ordering', 'online_payments', 'accounting_export', 'mobile_pos', 'customer_display']
const PREMIUM: FeatureKey[] = [...STANDARD, 'kiosk', 'kds', 'order_display', 'multi_outlet', 'advanced_reports', 'delivery_integration']

export const DEFAULT_PLANS: PlanDef[] = [
  { code: 'lite', name: 'Lite', tagline: 'Essential features for small businesses', monthlyPrice: 99, yearlyPrice: 990, currency: 'MYR', features: LITE, limits: { pos_terminals: 1, kiosks: 0, kds_screens: 0, outlets: 1, staff: 5 }, highlight: false, sortOrder: 1 },
  { code: 'standard', name: 'Standard', tagline: 'Advanced tools for growing businesses', monthlyPrice: 199, yearlyPrice: 1990, currency: 'MYR', features: STANDARD, limits: { pos_terminals: 3, kiosks: 0, kds_screens: 1, outlets: 1, staff: 20 }, highlight: false, sortOrder: 2 },
  { code: 'premium', name: 'Premium', tagline: 'Comprehensive solutions for large-scale operations', monthlyPrice: 349, yearlyPrice: 3490, currency: 'MYR', features: PREMIUM, limits: { pos_terminals: UNLIMITED, kiosks: 2, kds_screens: UNLIMITED, outlets: 3, staff: UNLIMITED }, highlight: true, sortOrder: 3 },
]

export type AddonDef = {
  code: string
  name: string
  description: string
  monthlyPrice: number
  currency: string
  features: FeatureKey[]
  limitsDelta: Partial<Limits>
  perUnit: boolean
  sortOrder: number
}

export const DEFAULT_ADDONS: AddonDef[] = [
  { code: 'connect', name: 'Connect Premium', description: 'Customer list, loyalty points, visit history and post-meal feedback', monthlyPrice: 90, currency: 'MYR', features: ['crm'], limitsDelta: {}, perUnit: false, sortOrder: 1 },
  { code: 'inventory', name: 'Inventory Premium', description: 'Real-time stock tracking, low-stock alerts and stock adjustments', monthlyPrice: 120, currency: 'MYR', features: ['inventory'], limitsDelta: {}, perUnit: false, sortOrder: 2 },
  { code: 'extra_terminal', name: 'Extra POS terminal', description: 'One more POS or mobile POS device on any plan', monthlyPrice: 40, currency: 'MYR', features: [], limitsDelta: { pos_terminals: 1 }, perUnit: true, sortOrder: 3 },
  { code: 'extra_kiosk', name: 'Extra kiosk', description: 'One more self-ordering kiosk (needs the kiosk feature, included in Premium)', monthlyPrice: 80, currency: 'MYR', features: [], limitsDelta: { kiosks: 1 }, perUnit: true, sortOrder: 4 },
  { code: 'extra_outlet', name: 'Extra outlet', description: 'One more branch under the same account', monthlyPrice: 150, currency: 'MYR', features: [], limitsDelta: { outlets: 1 }, perUnit: true, sortOrder: 5 },
]

export type Entitlements = {
  merchantId: string
  planCode: string
  planName: string
  status: SubscriptionStatus
  active: boolean
  trialEndsAt: string | null
  currentPeriodEnd: string | null
  features: FeatureKey[]
  limits: Limits
  addons: { code: string; quantity: number }[]
}

export type SubscriptionStatus = 'trial' | 'active' | 'past_due' | 'suspended' | 'cancelled'

export const hasFeature = (e: Pick<Entitlements, 'features' | 'active'> | null | undefined, key: FeatureKey) => !!e?.active && e.features.includes(key)
export const withinLimit = (limit: number, used: number) => limit === UNLIMITED || used < limit

/* ---- Roles & devices ---- */

export type Role = 'super_admin' | 'owner' | 'manager' | 'cashier' | 'waiter' | 'kitchen'
export const STAFF_ROLES: Role[] = ['owner', 'manager', 'cashier', 'waiter', 'kitchen']
export const ADMIN_ROLES: Role[] = ['owner', 'manager']
export const POS_ROLES: Role[] = ['owner', 'manager', 'cashier', 'waiter']
export const ROLE_LABELS: Record<Role, string> = { super_admin: 'Super admin', owner: 'Owner', manager: 'Manager', cashier: 'Cashier', waiter: 'Waiter', kitchen: 'Kitchen' }

export type DeviceType = 'POS' | 'MOBILE_POS' | 'KIOSK' | 'KDS' | 'ODS' | 'DISPLAY'
export const DEVICE_TYPES: { type: DeviceType; label: string; feature: FeatureKey; limit: keyof Limits | null; path: string }[] = [
  { type: 'POS', label: 'POS terminal', feature: 'pos', limit: 'pos_terminals', path: '/pos' },
  { type: 'MOBILE_POS', label: 'Mobile POS', feature: 'mobile_pos', limit: 'pos_terminals', path: '/pos' },
  { type: 'KIOSK', label: 'Self-ordering kiosk', feature: 'kiosk', limit: 'kiosks', path: '/kiosk' },
  { type: 'KDS', label: 'Kitchen display', feature: 'kds', limit: 'kds_screens', path: '/kds' },
  { type: 'ODS', label: 'Order display', feature: 'order_display', limit: 'kds_screens', path: '/ods' },
  { type: 'DISPLAY', label: 'Customer display', feature: 'customer_display', limit: null, path: '/pos/display' },
]

/* ---- Orders ---- */

export type Channel = 'POS' | 'QR' | 'KIOSK' | 'MOBILE'
export type OrderType = 'dine_in' | 'takeaway' | 'delivery'
export type OrderStatus = 'pending' | 'accepted' | 'preparing' | 'ready' | 'served' | 'completed' | 'rejected' | 'cancelled'
export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending: 'Waiting for confirmation',
  accepted: 'Confirmed',
  preparing: 'Preparing',
  ready: 'Ready',
  served: 'Served',
  completed: 'Completed',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
}
export const CHANNEL_LABELS: Record<Channel, string> = { POS: 'POS', QR: 'QR order', KIOSK: 'Kiosk', MOBILE: 'Mobile POS' }
export const ORDER_TYPE_LABELS: Record<OrderType, string> = { dine_in: 'Dine-in', takeaway: 'Takeaway', delivery: 'Delivery' }

/* ---- Kitchen display colours (Settings → Kitchen display) ---- */

export type KdsColorBy = 'type' | 'channel' | 'off'
export type KdsSettings = { colorBy: KdsColorBy; types: Record<OrderType, string>; channels: Record<Channel, string> }
export const KDS_DEFAULTS: KdsSettings = {
  colorBy: 'type',
  types: { dine_in: '#2563eb', takeaway: '#f97316', delivery: '#9333ea' },
  channels: { POS: '#475569', QR: '#059669', KIOSK: '#ca8a04', MOBILE: '#0891b2' },
}

/** Colour of a kitchen ticket, or null when colouring is off. Unknown/missing values fall back to the defaults. */
export function kdsColor(kds: Partial<KdsSettings> | null | undefined, order: { type: string; channel: string }): string | null {
  const k = { ...KDS_DEFAULTS, ...kds }
  if (k.colorBy === 'off') return null
  if (k.colorBy === 'channel') return k.channels?.[order.channel as Channel] ?? KDS_DEFAULTS.channels[order.channel as Channel] ?? null
  return k.types?.[order.type as OrderType] ?? KDS_DEFAULTS.types[order.type as OrderType] ?? null
}

/** Black or white text, whichever reads better on the given hex background. */
export function textOn(hex: string): '#000000' | '#ffffff' {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex)
  if (!m) return '#ffffff'
  const [r, g, b] = m.slice(1).map((x) => {
    const c = parseInt(x, 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
  return lum > 0.4 ? '#000000' : '#ffffff'
}
