// Places an order: prices the cart from the database, saves it as pending and opens a matching
// Razorpay order. Customers don't sign in; they give an email address for the confirmation and the
// link to their order. The browser only sends option ids, quantities and a code; it never decides
// the amount.
import { STATES } from '../../data/catalog.js'
import { usd } from '../../lib/format.js'
import { db } from '../../server/db.ts'
import { optional } from '../../server/env.ts'
import { json, post } from '../../server/http.ts'
import { createRazorpayOrder, RAZORPAY } from '../../server/razorpay.ts'

type Address = { name: string; phone: string; line1: string; line2: string; city: string; state: string; zip: string }

const clip = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

// Returns a tidy address, or the first problem found and the field it's in.
function readAddress(raw: Record<string, unknown> | undefined): Address | [field: string, problem: string] {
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

const CODE_PROBLEMS: Record<string, (detail: string) => string> = {
  code_unknown: () => 'That code isn’t valid. Remove it or try another.',
  code_ended: () => 'That code has ended. Remove it or try another.',
  code_minimum: (cents) => `That code is for orders of ${usd(Number(cents))} or more.`,
}

export const { POST, ALL } = post('We couldn’t place your order. Please try again in a moment.', async (req) => {
  const body = await req.json().catch(() => ({}))
  const email = clip(body.email, 200).toLowerCase()
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: 'Enter a valid email address.', field: 'email' }, 400)
  const address = readAddress(body.address)
  if (Array.isArray(address)) return json({ error: address[1], field: address[0] }, 400)

  const lines = Array.isArray(body.lines)
    ? body.lines.map((l: { variantId?: unknown; qty?: unknown }) => ({ variantId: String(l.variantId), qty: Math.trunc(Number(l.qty)) || 0 }))
    : []

  const { data: order, error } = await db().rpc('place_order', {
    p_email: email,
    p_lines: lines,
    p_address: address,
    p_code: clip(body.code, 20) || null,
  })

  if (error) {
    // Raised as "code" or "code:detail" (an option's id, or a code's minimum).
    const [code, detail] = error.message.split(':')
    if (code === 'out_of_stock' || code === 'unavailable') {
      return json({ error: 'Something in your cart just sold out or changed. Please check your cart.', code, variantId: detail }, 409)
    }
    if (code === 'empty_cart') return json({ error: 'Your cart is empty.', code }, 400)
    if (code === 'bad_quantity' || code === 'cart_too_large') return json({ error: 'Please check the quantities in your cart.', code }, 400)
    if (code === 'total_too_low') return json({ error: 'This order is too small to pay for online. Please contact us.', code }, 400)
    if (CODE_PROBLEMS[code]) return json({ error: CODE_PROBLEMS[code](detail), code }, 409)
    throw error
  }

  const answer = { orderId: order.id, number: order.number, amount: order.total }

  // On your own computer, without Razorpay keys, checkout offers a pretend payment instead.
  if (import.meta.env.DEV && !optional('GSQUARE_RAZORPAY_KEY_ID')) return json({ ...answer, pretend: true })

  let rzp
  try {
    rzp = await createRazorpayOrder(order.total, `GSQ-${order.number}`, { site: 'g_square', order_id: order.id, email })
  } catch (e) {
    await db().from('orders').delete().eq('id', order.id)
    throw e
  }
  const { error: saveError } = await db().from('orders').update({ razorpay_order_id: rzp.id }).eq('id', order.id)
  if (saveError) throw saveError

  return json({
    ...answer,
    razorpayOrderId: rzp.id,
    amount: rzp.amount,
    currency: rzp.currency,
    keyId: RAZORPAY.keyId(),
    prefill: { name: address.name, email, contact: `+1${address.phone.replace(/\D/g, '')}` },
  })
})
