import crypto from 'node:crypto'

/** URL-safe random token (QR table tokens, order tracking tokens). */
export const randomToken = (bytes = 12) => crypto.randomBytes(bytes).toString('base64url')

/** Numeric code of `digits` length (device pairing codes). */
export const randomDigits = (digits = 6) => String(crypto.randomInt(0, 10 ** digits)).padStart(digits, '0')

export const slugify = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'restaurant'

export const clamp = (n: number, min: number, max: number) => Math.min(Math.max(n, min), max)

/** Today's date (YYYY-MM-DD) in a time zone, used for daily order and invoice counters. */
export function localDate(tz = 'Asia/Kuala_Lumpur', d = new Date()) {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
  } catch {
    return d.toISOString().slice(0, 10)
  }
}
