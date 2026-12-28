// What a product page tells Meta, Google and link previews about its product: Open Graph tags and
// schema.org JSON-LD in the page's <head>. The server (src/pages/products/[slug].astro) writes
// them into the page, so they're there before any JavaScript runs. Product.jsx keeps them right as
// visitors move between products.
import { categoryOf } from '../data/catalog.js'
import { salePrice } from './sale.js'

const BRAND = 'G Square Home Decor'
const MARK = 'data-product-meta'

// Meta only accepts JPEG or PNG photos. Every WebP photo has a JPEG copy under the same name: the
// site's own get theirs at build time (scripts/meta-images.mjs), uploads when they're uploaded.
const jpeg = (src, origin) => new URL(src.replace(/\.webp$/i, '.jpg'), origin).href
const dollars = (cents) => (cents / 100).toFixed(2)

// A database row (with its variants) as one item: the lowest price, and the photos and stock of
// the glass being looked at.
export function summary(row, sale, glass) {
  const variants = [...(row.variants ?? [])].sort((a, b) => a.position - b.position)
  const shown = (glass && variants.find((v) => v.glass === glass)) || variants[0]
  const full = variants.map((v) => v.price ?? row.price).filter((p) => p != null)
  const lowest = full.length ? Math.min(...full) : null
  const price = salePrice(lowest, row, sale)
  const was = price != null && price < lowest ? Math.max(row.compare_at || 0, lowest) : row.compare_at > lowest ? row.compare_at : null
  const others = variants.filter((v) => v !== shown).map((v) => v.images?.[0])
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    option: glass && shown?.glass === glass ? shown.name : null,
    category: row.category,
    description: row.description,
    price,
    was,
    highest: full.length ? salePrice(Math.max(...full), row, sale) : null,
    images: [...new Set([...(shown?.images ?? []), ...others, ...(row.images ?? [])].filter(Boolean))].slice(0, 10),
    inStock: variants.some((v) => v.stock !== 0),
  }
}

export function productMeta(item, origin) {
  const category = categoryOf(item.category)
  const description = item.description || category?.about || item.title
  const url = `${origin}/products/${item.slug}`
  const photos = item.images.map((src) => jpeg(src, origin))
  const id = String(item.id)
  const title = item.option ? `${item.title} in ${item.option}` : item.title
  const stock = item.inStock ? 'InStock' : 'OutOfStock'
  return {
    title,
    description,
    tags: [
      ['og:type', 'product'],
      ['og:site_name', BRAND],
      ['og:title', title],
      ['og:description', description],
      ['og:url', url],
      ...(photos[0] ? [['og:image', photos[0]]] : []),
      ['product:retailer_item_id', id],
      ['product:brand', BRAND],
      ...(item.price != null ? [['product:price:amount', dollars(item.price)], ['product:price:currency', 'USD']] : []),
      ['product:availability', item.inStock ? 'in stock' : 'out of stock'],
      ['product:condition', 'new'],
    ],
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'Product',
      productID: id,
      sku: id,
      name: item.title,
      description,
      url,
      image: photos,
      material: 'Brass',
      brand: { '@type': 'Brand', name: BRAND },
      category: category?.label,
      // No price means it's sold by quote, and Google wants no offer then.
      ...(item.price != null && {
        offers: {
          ...(item.highest > item.price
            ? { '@type': 'AggregateOffer', lowPrice: dollars(item.price), highPrice: dollars(item.highest) }
            : { '@type': 'Offer', price: dollars(item.price) }),
          url,
          priceCurrency: 'USD',
          availability: `https://schema.org/${stock}`,
          itemCondition: 'https://schema.org/NewCondition',
        },
      }),
    },
  }
}

const escapeAttr = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
// A "</script>" inside the data would end the script tag early.
const jsonForScript = (data) => JSON.stringify(data).replace(/</g, '\\u003c')

// The tags as HTML, for the server to put in <head>.
export function productMetaHtml(meta) {
  const tags = meta.tags.map(([p, c]) => `<meta property="${p}" content="${escapeAttr(c)}" ${MARK}>`)
  return [...tags, `<script type="application/ld+json" ${MARK}>${jsonForScript(meta.jsonLd)}</script>`].join('')
}

// In the browser: replace whatever product tags the page has with this product's.
export function showProductMeta(meta) {
  clearProductMeta()
  for (const [property, content] of meta.tags) {
    const el = document.createElement('meta')
    el.setAttribute('property', property)
    el.setAttribute('content', content)
    el.setAttribute(MARK, '')
    document.head.append(el)
  }
  const ld = document.createElement('script')
  ld.type = 'application/ld+json'
  ld.setAttribute(MARK, '')
  ld.textContent = JSON.stringify(meta.jsonLd)
  document.head.append(ld)
}

// Leaving a product page: other pages mustn't look like that product to Meta or Google.
export function clearProductMeta() {
  document.querySelectorAll(`[${MARK}]`).forEach((el) => el.remove())
}
