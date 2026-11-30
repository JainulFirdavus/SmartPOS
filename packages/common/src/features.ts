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

export type KdsColorBy = 'type' | 'channel' | 'station' | 'off'
export type KdsStation = { key: string; name: string; color: string }
/** start_done: tap an item to start cooking it, tap again when done (both timed). done_only: one tap marks it done. */
export type KdsItemFlow = 'start_done' | 'done_only'
/** Kitchen / order display layout: tickets as a grid (three sizes) or as a list. */
export type DisplayLayout = 'grid' | 'list'
export type DisplayGrid = 'compact' | 'standard' | 'large'
export type DisplayView = { layout: DisplayLayout; grid: DisplayGrid }
export const DISPLAY_GRIDS: { value: DisplayGrid; label: string; kds: string; ods: string }[] = [
  { value: 'compact', label: 'Compact', kds: 'Small tickets, most orders on screen', ods: 'Many small numbers' },
  { value: 'standard', label: 'Standard', kds: 'Balanced size for most kitchens', ods: 'Medium numbers' },
  { value: 'large', label: 'Large', kds: 'Big text, readable from a distance', ods: 'Huge numbers for a big TV' },
]
export type KdsSettings = {
  colorBy: KdsColorBy; itemFlow: KdsItemFlow; types: Record<OrderType, string>; channels: Record<Channel, string>; stations: KdsStation[]
  /** Show "PAID" / "NOT PAID" on kitchen tickets. */
  showPayment: boolean
  /** Show "Paid" / "Pay at counter" next to numbers on the order display. */
  odsShowPayment: boolean
  kdsView: DisplayView
  odsView: DisplayView
}
export const DEFAULT_STATIONS: KdsStation[] = [
  { key: 'kitchen', name: 'Kitchen', color: '#dc2626' },
  { key: 'bar', name: 'Bar / drinks', color: '#0891b2' },
  { key: 'grill', name: 'Grill', color: '#ea580c' },
  { key: 'dessert', name: 'Dessert', color: '#db2777' },
]
export const KDS_DEFAULTS: KdsSettings = {
  colorBy: 'type',
  itemFlow: 'start_done',
  types: { dine_in: '#2563eb', takeaway: '#f97316', delivery: '#9333ea' },
  channels: { POS: '#475569', QR: '#059669', KIOSK: '#ca8a04', MOBILE: '#0891b2' },
  stations: DEFAULT_STATIONS,
  showPayment: true,
  odsShowPayment: false,
  kdsView: { layout: 'grid', grid: 'standard' },
  odsView: { layout: 'grid', grid: 'standard' },
}

/** Settings as stored, with anything missing filled from the defaults. */
export function kdsSettings(kds: Partial<KdsSettings> | null | undefined): KdsSettings {
  return {
    ...KDS_DEFAULTS,
    ...kds,
    types: { ...KDS_DEFAULTS.types, ...kds?.types },
    channels: { ...KDS_DEFAULTS.channels, ...kds?.channels },
    stations: kds?.stations?.length ? kds.stations : DEFAULT_STATIONS,
    kdsView: { ...KDS_DEFAULTS.kdsView, ...kds?.kdsView },
    odsView: { ...KDS_DEFAULTS.odsView, ...kds?.odsView },
  }
}

/** A station by key; a dish whose station was removed still shows, in grey, under its old key. */
export function kdsStation(kds: Partial<KdsSettings> | null | undefined, key: string | null | undefined): KdsStation {
  const k = key || 'kitchen'
  return kdsSettings(kds).stations.find((s) => s.key === k) ?? { key: k, name: k.charAt(0).toUpperCase() + k.slice(1), color: '#64748b' }
}

/** Ticket band colour, or null when colouring is off (in station mode the band is split per station instead). */
export function kdsColor(kds: Partial<KdsSettings> | null | undefined, order: { type: string; channel: string }): string | null {
  const k = kdsSettings(kds)
  if (k.colorBy === 'off' || k.colorBy === 'station') return null
  if (k.colorBy === 'channel') return k.channels[order.channel as Channel] ?? null
  return k.types[order.type as OrderType] ?? null
}

/** Station key from a display name: "Bar / drinks" → "bar-drinks". */
export const stationKey = (name: string) => name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'station'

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

/* ---- Kiosk screen look (Admin → Settings → Kiosk screen) ---- */

export type KioskLayout = {
  /** Classic / Aurora, light / dark; accent '' = the brand colour from QR menu design. */
  theme: { style: 'classic' | 'aurora'; mode: 'light' | 'dark'; accent: string }
  font: 'brand' | 'modern' | 'rounded' | 'elegant' | 'bold'
  /** Size everything to the screen it runs on (a 10" tablet and a 32" kiosk both look right). */
  autoFit: boolean
  /** Extra size on top, in percent (70–140). */
  scale: number
  columns: 'auto' | '2' | '3' | '4' | '5' | '6'
  /** Card width when columns are automatic. */
  cardSize: 'sm' | 'md' | 'lg'
  cardImage: 'wide' | 'square' | 'none'
  cardDescription: boolean
  corners: 'sharp' | 'soft' | 'round'
  categoryNav: 'side' | 'top'
  categoryImages: boolean
  popup: 'center' | 'sheet' | 'full'
  popupImage: boolean
  attractOffers: boolean
  menuOffers: boolean
}
export const KIOSK_LAYOUT_DEFAULTS: KioskLayout = {
  theme: { style: 'classic', mode: 'light', accent: '' },
  font: 'brand',
  autoFit: true,
  scale: 100,
  columns: 'auto',
  cardSize: 'md',
  cardImage: 'wide',
  cardDescription: false,
  corners: 'round',
  categoryNav: 'side',
  categoryImages: true,
  popup: 'center',
  popupImage: true,
  attractOffers: true,
  menuOffers: true,
}
export function kioskLayout(v: Partial<KioskLayout> | null | undefined): KioskLayout {
  return { ...KIOSK_LAYOUT_DEFAULTS, ...v, theme: { ...KIOSK_LAYOUT_DEFAULTS.theme, ...v?.theme } }
}
