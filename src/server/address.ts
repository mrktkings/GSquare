// A US delivery address, as typed at checkout or on the account page.
import { STATES } from '../data/catalog.js'

export type Address = { name: string; phone: string; line1: string; line2: string; city: string; state: string; zip: string }

export const clip = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

// Returns a tidy address, or the first problem found and the field it's in.
export function readAddress(raw: Record<string, unknown> | undefined): Address | [field: string, problem: string] {
  const digits = clip(raw?.phone, 30).replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '')
  const a = {
    name: clip(raw?.name, 80),
    phone: digits.replace(/^(\d{3})(\d{3})(\d{4})$/, '($1) $2-$3'),
    line1: clip(raw?.line1, 120),
    line2: clip(raw?.line2, 120),
    city: clip(raw?.city, 60),
    state: clip(raw?.state, 2).toUpperCase(),
    zip: clip(raw?.zip, 10),
  }
  if (a.name.length < 2) return ['name', 'Enter the full name for delivery.']
  if (a.line1.length < 3) return ['line1', 'Enter the street address.']
  if (a.city.length < 2) return ['city', 'Enter the city.']
  if (!Object.hasOwn(STATES, a.state)) return ['state', 'Choose the state.']
  if (!/^\d{5}(-\d{4})?$/.test(a.zip)) return ['zip', 'Enter a 5-digit ZIP code.']
  if (!/^\d{10}$/.test(digits)) return ['phone', 'Enter a 10-digit US phone number.']
  return a
}
