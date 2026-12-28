// Razorpay calls this when a payment is captured, so an order still gets marked
// paid if the customer closed the tab before verify-payment ran.
// Dashboard → Settings → Webhooks: point it here, tick payment.captured and
// order.paid, and use the same secret as GSQUARE_RAZORPAY_WEBHOOK_SECRET.
// Payments for orders that aren't G Square's are acknowledged and ignored.
import { orderConfirmed } from '../../server/confirmed.ts'
import { db } from '../../server/db.ts'
import { json, post } from '../../server/http.ts'
import { hmacHex, RAZORPAY, sameText } from '../../server/razorpay.ts'

// A failure answers 500, which makes Razorpay try again later: what we want here.
export const { POST, ALL } = post('Could not record payment.', async (req, { cache }) => {
  // The signature covers the exact bytes Razorpay sent, so read the raw body first.
  const body = await req.text()
  const signature = req.headers.get('x-razorpay-signature') ?? ''
  const expected = await hmacHex(RAZORPAY.webhookSecret(), body)
  if (!sameText(expected, signature)) return json({ error: 'Bad signature.' }, 400)

  const event = JSON.parse(body)
  if (event.event !== 'payment.captured' && event.event !== 'order.paid') return json({ ok: true, ignored: event.event })

  const payment = event.payload?.payment?.entity
  if (!payment?.order_id) return json({ ok: true, ignored: 'no order' })

  const { data: order, error: readError } = await db()
    .from('orders')
    .select('id')
    .eq('razorpay_order_id', payment.order_id)
    .maybeSingle()
  if (readError) throw readError
  if (!order) return json({ ok: true, ignored: 'unknown order' })

  // True only the first time (verify-payment may have got there already).
  const { data: justPaid, error } = await db().rpc('mark_order_paid', { p_order: order.id, p_payment: payment.id })
  if (error) throw error
  if (justPaid) await orderConfirmed(order.id, cache)
  return json({ ok: true })
})
