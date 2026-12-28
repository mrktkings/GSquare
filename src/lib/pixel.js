// Meta Pixel events. The pixel's base code is in src/layouts/Site.astro, which records the first
// PageView; Layout.jsx records one for each page after that.
//
// Products are identified by their id here, the same id product pages give Meta's catalogue
// (src/lib/productMeta.js). Nothing happens if the pixel isn't set up, or didn't load.
const track = (event, data, options) => window.fbq?.('track', event, data, options)
const money = (cents) => ({ value: cents / 100, currency: 'USD' })

// Not for order pages: whoever has their address can open the order, so Meta never gets it.
export function trackPage(pathname) {
  if (!pathname.startsWith('/orders/')) track('PageView')
}

// Two glasses of one design are one catalogue item, so their quantities are added up.
function cartContents(lines) {
  const byProduct = new Map()
  for (const l of lines) {
    const id = String(l.product.id)
    const item = byProduct.get(id) || { id, quantity: 0, item_price: l.price / 100 }
    item.quantity += l.qty
    byProduct.set(id, item)
  }
  const contents = [...byProduct.values()]
  return { content_type: 'product', content_ids: contents.map((c) => c.id), contents, num_items: lines.reduce((n, l) => n + l.qty, 0) }
}

const one = (product) => ({ content_type: 'product', content_ids: [String(product.id)], content_name: product.title })

export const trackProductView = (product) => track('ViewContent', { ...one(product), ...(product.price != null && money(product.price)) })
export const trackAddToCart = (product, price, qty) => track('AddToCart', { ...one(product), ...money(price * qty) })
export const trackCheckout = (lines, total) => track('InitiateCheckout', { ...cartContents(lines), ...money(total) })
export const trackLead = (what) => track('Lead', { content_name: what })

// The event id lets Meta drop a duplicate. It carries the order's number, not its id, which
// would open the order page.
export const trackPurchase = (number, lines, cents) =>
  track('Purchase', { ...cartContents(lines), ...money(cents) }, { eventID: `order-${number}` })
