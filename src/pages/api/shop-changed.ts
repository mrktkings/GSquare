// The admin calls this after saving a product or the Offers page, so shoppers see the change
// straight away. It also brings Meta's catalogue in step. Admins only.
// POST { productId? }: that product, or every product ("Send them all now", or a new sale).
// With { meta: false }, only the shop.
import { refreshShop } from '../../server/catalogue.ts'
import { isAdmin } from '../../server/db.ts'
import { json, post, TRY_AGAIN } from '../../server/http.ts'
import { metaConfigured, syncAll, syncOne } from '../../server/meta.ts'

export const { POST, ALL } = post(TRY_AGAIN, async (request, { cache }) => {
  if (!(await isAdmin(request))) return json({ error: 'Admins only. Please sign in again.' }, 403)
  const { productId, meta } = await request.json().catch(() => ({}))
  await refreshShop(cache)
  if (meta === false) return json({ ok: true })
  if (!metaConfigured()) {
    return json({ error: 'The Meta catalogue isn’t connected yet (store-guide/keys.md).', code: 'not_configured' }, 503)
  }
  try {
    return json(productId ? await syncOne(Number(productId)) : await syncAll())
  } catch (e) {
    // Meta's own words say what to fix.
    console.error('Meta sync failed.', e)
    return json({ error: e instanceof Error ? e.message : TRY_AGAIN }, 502)
  }
})
