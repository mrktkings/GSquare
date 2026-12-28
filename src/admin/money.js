// Prices are typed in dollars and kept in whole cents.
export const toDollars = (cents) => (cents == null ? '' : cents % 100 ? (cents / 100).toFixed(2) : String(cents / 100))

// '' is null (no price). Anything that isn't money is NaN.
export function toCents(text) {
  const t = String(text).replace(/[$,\s]/g, '')
  if (!t) return null
  return /^\d{1,7}(\.\d{1,2})?$/.test(t) ? Math.round(Number(t) * 100) : NaN
}

// '' is null (not counted).
export const toCount = (text) => (/^\d{1,5}$/.test(String(text).trim()) ? Number(text) : String(text).trim() ? NaN : null)

export const slugify = (s) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

// A name or web address that's already used, whether from the live database or the local one.
export const isTaken = (err) => err?.code === '23505' || err?.code === 'WRITE_CONFLICT' || err?.status === 409
