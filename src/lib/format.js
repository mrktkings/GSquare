const day = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
const moment = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

// Blank rather than throwing when a date is missing, so one odd row can't break a page.
const safe = (format) => (iso) => {
  // A date with no time is that day here, not midnight in London.
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? `${iso}T12:00:00` : iso)
  return iso && !Number.isNaN(date.getTime()) ? format.format(date) : ''
}

export const formatDate = safe(day)
export const formatDateTime = safe(moment)

// Money is whole cents everywhere. $4,850 for round amounts, $4,850.50 otherwise.
export const usd = (cents) => {
  const whole = cents % 100 === 0
  return (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })
}

export const plural = (n, one, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`

export const telLink = (phone) => `tel:${String(phone).replace(/[^\d+]/g, '')}`

// A number without its country code is taken for a US one.
export const whatsappLink = (phone, text) => {
  const digits = String(phone).replace(/\D/g, '')
  return `https://wa.me/${digits.length === 10 ? `1${digits}` : digits}${text ? `?text=${encodeURIComponent(text)}` : ''}`
}

export const addressLines = (a) => [a.name, a.line1, a.line2, `${a.city}, ${a.state} ${a.zip}`, a.phone].filter((l) => l?.trim())
