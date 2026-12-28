// Confirms a payment the Razorpay window reported as successful. The signature proves the payment
// id and order id came from Razorpay, not from the browser, so no login is needed: only a real
// payment for this order gets past it.
import { orderConfirmed } from '../../server/confirmed.ts'
import { db } from '../../server/db.ts'
import { optional } from '../../server/env.ts'
import { json, post, UUID } from '../../server/http.ts'
import { hmacHex, RAZORPAY, sameText } from '../../server/razorpay.ts'

const FAILED = 'We couldn’t confirm the payment yet. If money was taken, your order will update shortly.'

export const { POST, ALL } = post(FAILED, async (req, { cache }) => {
  const { orderId, razorpay_order_id, razorpay_payment_id, razorpay_signature, pretend } = await req.json().catch(() => ({}))
  // Never in a build: only "npm run dev" without Razorpay keys takes a pretend payment.
  const pretending = import.meta.env.DEV && pretend === true && !optional('GSQUARE_RAZORPAY_KEY_ID')
  if (!UUID.test(orderId ?? '') || (!pretending && (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature))) {
    return json({ error: 'Payment details are missing.' }, 400)
  }

  const { data: order, error: readError } = await db().from('orders').select('id, number, razorpay_order_id').eq('id', orderId).maybeSingle()
  if (readError) throw readError
  if (!order) return json({ error: 'This payment doesn’t match your order.' }, 400)

  if (!pretending) {
    if (order.razorpay_order_id !== razorpay_order_id) return json({ error: 'This payment doesn’t match your order.' }, 400)
    const expected = await hmacHex(RAZORPAY.keySecret(), `${razorpay_order_id}|${razorpay_payment_id}`)
    if (!sameText(expected, String(razorpay_signature))) return json({ error: 'We couldn’t confirm this payment.' }, 400)
  }

  // True only the first time (the webhook may have got there already).
  const { data: justPaid, error } = await db().rpc('mark_order_paid', {
    p_order: order.id,
    p_payment: pretending ? 'pretend_payment' : razorpay_payment_id,
  })
  if (error) throw error
  if (justPaid) await orderConfirmed(order.id, cache)

  return json({ ok: true, orderId: order.id, number: order.number })
})
