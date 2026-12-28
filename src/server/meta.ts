// Keeps the Meta catalogue (Facebook and Instagram shops and ads) in step with the shop,
// through Meta's Catalog Batch API:
//
// - After a product is saved or deleted in the admin: that product. A live one is sent to
//   Meta; one switched off or deleted is removed.
// - "Sync to Meta" on the admin's Products page, and after the discount changes: every live
//   product, and anything else in the catalogue is removed.
// - After an order: the pieces bought, whose stock has changed.
//
// Needs META_CATALOG_ID and META_CATALOG_TOKEN, a system-user token with catalog_management
// (Amplify → Environment variables). The catalogue belongs to the shop: anything in it that
// isn't a live product here is removed by the full sync.
// Field reference: https://developers.facebook.com/docs/commerce-platform/catalog/fields
import { productMeta } from '../lib/productMeta.js'
import { type Item, items } from './catalogue.ts'
import { db } from './db.ts'
import { env, optional, site } from './env.ts'

const GRAPH = 'https://graph.facebook.com/v25.0'
const catalogue = () => env('META_CATALOG_ID')
const token = () => env('META_CATALOG_TOKEN')
const dollars = (cents: number) => `${(cents / 100).toFixed(2)} USD`

export const metaConfigured = () => !!optional('META_CATALOG_ID') && !!optional('META_CATALOG_TOKEN')

type Change = { method: 'UPDATE' | 'DELETE'; data: Record<string, unknown> }

// One catalogue item per product, with the product's id as its id: the same id product
// pages and the pixel's events use (src/lib/productMeta.js, src/lib/pixel.js).
function metaItem(item: Item) {
  const meta = productMeta(item, site())
  return {
    id: String(item.id),
    title: item.title,
    description: meta.description,
    availability: item.inStock ? 'in stock' : 'out of stock',
    condition: 'new',
    // Meta's "price" is the full price; a "was" price makes the current one a sale.
    price: dollars(item.was ?? item.price!),
    ...(item.was && { sale_price: dollars(item.price!) }),
    link: meta.jsonLd.url,
    image_link: meta.jsonLd.image[0],
    additional_image_link: meta.jsonLd.image.slice(1),
    brand: 'G Square Home Decor',
    product_type: meta.jsonLd.category,
    google_product_category: 'Home & Garden > Lighting > Lighting Fixtures',
  }
}

// Meta needs a price, so pieces sold by quote aren't sent.
const priced = (list: Item[]) => list.filter((i) => i.price != null)

// `path` is relative to GRAPH, or a full URL (Meta's "next page" links, which can name a
// newer API version than GRAPH).
async function graph(path: string, init?: RequestInit) {
  const res = await fetch(path.startsWith('https://') ? path : `${GRAPH}/${path}`, {
    ...init,
    signal: AbortSignal.timeout(20_000),
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok || body.error) throw new Error(`Meta: ${body.error?.message || res.status}`)
  return body
}

// Every item id (retailer id) in the catalogue.
async function catalogueIds() {
  const ids: string[] = []
  let next = `${catalogue()}/products?fields=retailer_id&limit=500&access_token=${token()}`
  // Meta can hand back a "next" link even on the last page, so an empty page ends it too.
  while (next) {
    const page = await graph(next)
    ids.push(...page.data.map((p: { retailer_id: string }) => p.retailer_id))
    next = page.data.length ? page.paging?.next : ''
  }
  return ids
}

const send = async (changes: Change[]) => {
  const body = new URLSearchParams({ access_token: token(), item_type: 'PRODUCT_ITEM', requests: JSON.stringify(changes) })
  const { handles = [] } = await graph(`${catalogue()}/items_batch`, { method: 'POST', body })
  return handles as string[]
}

// Meta handles changes in the background. This waits briefly for it to finish, so problems
// with individual items can be shown in the admin.
async function problemsWith(handles: string[]) {
  const problems: string[] = []
  for (const handle of handles) {
    for (let i = 0; i < 8; i++) {
      await new Promise((r) => setTimeout(r, 1000))
      const status = await graph(
        `${catalogue()}/check_batch_request_status?handle=${encodeURIComponent(handle)}&access_token=${token()}`,
      )
      const s = status.data?.[0]
      if (s?.status !== 'finished') continue
      for (const e of s.errors || []) problems.push(`${e.id ?? ''} ${e.message}`.trim())
      break
    }
  }
  return problems
}

const update = (p: Item): Change => ({ method: 'UPDATE', data: metaItem(p) })
const remove = (id: string): Change => ({ method: 'DELETE', data: { id } })

export async function syncAll() {
  const products = priced(await items())
  // A failed or empty read must never empty the catalogue.
  if (!products.length) throw new Error('No live products with a price found, so the catalogue was left as it is.')
  const live = new Set(products.map((p) => String(p.id)))
  const stale = (await catalogueIds()).filter((id) => !live.has(id))
  const problems = await problemsWith(await send([...products.map(update), ...stale.map(remove)]))
  return { sent: products.length, removed: stale.length, problems }
}

export async function syncOne(productId: number) {
  const [product] = priced(await items({ ids: [productId] }))
  const problems = await problemsWith(await send([product ? update(product) : remove(String(productId))]))
  return { sent: product ? 1 : 0, removed: product ? 0 : 1, problems }
}

// The pieces in a confirmed order, whose stock has just changed.
export async function syncOrderToMeta(orderId: string) {
  if (!metaConfigured()) return
  try {
    const { data, error } = await db().from('order_items').select('product_id').eq('order_id', orderId)
    if (error) throw error
    const ids = [...new Set(data.map((i) => i.product_id).filter((id) => id != null))]
    const products = ids.length ? priced(await items({ ids })) : []
    if (products.length) await send(products.map(update))
  } catch (e) {
    console.error(`Meta wasn't told about the stock sold in order ${orderId}. "Sync to Meta" puts it right.`, e)
  }
}
