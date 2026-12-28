import { sendAsAdmin } from '../lib/backend.js'

// After a change in the admin, tells the server (src/pages/api/shop-changed.ts): shoppers then
// see it straight away, and products go to the Meta catalogue. With { productId }, just that
// product; with { meta: false }, only the shop. It doesn't hold up the page: shoppers see the
// change within minutes even if this fails.
export function shopChanged(what = {}) {
  sendAsAdmin('shop-changed', what).then(
    (r) => r.problems?.length && console.warn('Meta catalogue:', r.problems),
    (err) => err.code !== 'not_configured' && console.warn('The shop or Meta wasn’t updated straight away.', err),
  )
}
