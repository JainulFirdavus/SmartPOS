/** Money helpers shared by services and the web app (no Node imports). Amounts are plain numbers in major units. */
export const round2 = (n: number) => Math.round((Number(n) + Number.EPSILON) * 100) / 100

/** Malaysian cash rounding: bills paid in cash round to the nearest 5 sen. */
export const roundTo5Sen = (n: number) => round2(Math.round(round2(n) * 20) / 20)

export function formatMoney(amount: number, currency = 'MYR', locale = 'en-MY') {
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(Number(amount) || 0)
  } catch {
    return `${currency} ${(Number(amount) || 0).toFixed(2)}`
  }
}

export type PaymentMethod = 'cash' | 'card' | 'qr' | 'online'

export type PricingSettings = {
  taxRate: number
  taxLabel: string
  serviceChargeRate: number
  cashRounding: boolean
}

export type PricingInput = { discount?: number; paymentMethod: PaymentMethod; paid?: number }

export type Pricing = {
  subtotal: number
  discount: number
  serviceCharge: number
  taxRate: number
  taxLabel: string
  tax: number
  rounding: number
  total: number
  paymentMethod: PaymentMethod
  paid: number
  change: number
}

/** Price a bill (ported from POS server/src/sales.js priceSale). Service charge applies after discount, tax on top. */
export function priceBill(subtotalRaw: number, input: PricingInput, settings: PricingSettings): Pricing {
  const subtotal = round2(subtotalRaw)
  const discount = round2(Math.min(Math.max(Number(input.discount) || 0, 0), subtotal))
  const base = round2(subtotal - discount)
  const serviceCharge = round2((base * (settings.serviceChargeRate || 0)) / 100)
  const tax = round2(((base + serviceCharge) * (settings.taxRate || 0)) / 100)
  const exact = round2(base + serviceCharge + tax)
  const total = input.paymentMethod === 'cash' && settings.cashRounding ? roundTo5Sen(exact) : exact
  const paid = input.paymentMethod === 'cash' ? round2(Number(input.paid ?? total)) : total
  return {
    subtotal,
    discount,
    serviceCharge,
    taxRate: settings.taxRate || 0,
    taxLabel: settings.taxLabel || 'SST',
    tax,
    rounding: round2(total - exact),
    total,
    paymentMethod: input.paymentMethod,
    paid,
    change: round2(paid - total),
  }
}
