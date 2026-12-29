// Places an order: prices the cart from the database, saves it as pending and opens a matching
// Razorpay order. Customers don't have to log in; they give an email address for the confirmation and the
// link to their order. The browser only sends option ids, quantities and a code; it never decides
// the amount.
import { usd } from '../../lib/format.js'
import { account } from '../../server/account.ts'
import { clip, readAddress } from '../../server/address.ts'
import { db } from '../../server/db.ts'
import { optional } from '../../server/env.ts'
import { json, post } from '../../server/http.ts'
import { createRazorpayOrder, RAZORPAY } from '../../server/razorpay.ts'

const CODE_PROBLEMS: Record<string, (detail: string) => string> = {
  code_unknown: () => 'That code isn’t valid. Remove it or try another.',
  code_ended: () => 'That code has ended. Remove it or try another.',
  code_minimum: (cents) => `That code is for orders of ${usd(Number(cents))} or more.`,
}

export const { POST, ALL } = post('We couldn’t place your order. Please try again in a moment.', async (req, { cookies }) => {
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

  // A logged-in customer's first address is kept for next time. Never worth losing an order over.
  try {
    const customer = await account(cookies)
    if (customer && !customer.address) await db().from('customers').update({ address }).eq('id', customer.id)
  } catch (e) {
    console.error('Could not keep the address.', e)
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
