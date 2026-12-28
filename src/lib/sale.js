// The discount set on the admin's Offers page: a percentage off every product, some
// collections, or hand-picked products.
//
// The shop, the admin and the server (link previews and the Meta catalogue) all work out
// prices here. What a customer is charged comes from sale_price in the database
// (migrations/), which does the same sum, so change the two together.

// From the settings row. Null when there's no discount.
export function saleFromRow(row) {
  if (!row?.sale_enabled) return null
  return { percent: row.sale_percent, scope: row.sale_scope, collections: row.sale_collections, products: row.sale_products }
}

// `product` needs id and category; database rows and the app's products both have them.
export function inSale(product, sale) {
  if (!sale) return false
  if (sale.scope === 'collections') return sale.collections.includes(product.category)
  if (sale.scope === 'products') return sale.products.includes(product.id)
  return true
}

export function salePrice(price, product, sale) {
  if (price == null || !inSale(product, sale)) return price
  return Math.max(1, Math.round((price * (100 - sale.percent)) / 100))
}
