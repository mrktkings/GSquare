// The admin sends the customer an email about their order: "shipped" when tracking is added, or
// either one again. Admins only. POST { orderId, kind }.
import { isAdmin } from '../../server/db.ts'
import { emailOrder } from '../../server/email.ts'
import { json, post, TRY_AGAIN, UUID } from '../../server/http.ts'

export const { POST, ALL } = post(TRY_AGAIN, async (request) => {
  if (!(await isAdmin(request))) return json({ error: 'Admins only. Please sign in again.' }, 403)
  const { orderId, kind } = await request.json().catch(() => ({}))
  if (!UUID.test(orderId ?? '') || (kind !== 'confirmed' && kind !== 'shipped')) return json({ error: TRY_AGAIN }, 400)
  try {
    await emailOrder(orderId, kind)
  } catch (e) {
    return json({ error: `The email wasn’t sent. ${e instanceof Error ? e.message : ''}`.trim() }, 502)
  }
  return json({ ok: true })
})
