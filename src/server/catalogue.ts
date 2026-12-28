// The shop's live products, glass library and settings, for the pages, the sitemap and Meta.
//
// Shoppers get them from /api/catalogue, which Amplify keeps a copy of close to them, so
// browsing is fast and doesn't wake the database (it sleeps after a few quiet minutes).
// refreshShop throws the copies away whenever a product, price or stock changes.
import type { APIContext } from 'astro'
import { summary } from '../lib/productMeta.js'
import { saleFromRow } from '../lib/sale.js'
import { shopDb } from './db.ts'

type Cache = APIContext['cache']
export type Variant = {
  id: string
  name: string | null
  glass: string | null
  price: number | null
  images: string[]
  stock: number | null
  position: number
}
export type Product = {
  id: number
  slug: string
  title: string
  category: string
  price: number | null
  compare_at: number | null
  description: string | null
  images: string[]
  updated_at: string
  variants: Variant[]
}

const TAG = 'shop'

// A copy is used for ten minutes, then shown once more while a new one is made.
export const keepCopy = (cache: Cache) => cache.set({ maxAge: 600, swr: 86_400, tags: [TAG] })

export async function refreshShop(cache: Cache) {
  try {
    await cache.invalidate({ tags: [TAG] })
  } catch (e) {
    // The copies still run out by themselves within minutes.
    console.error('The shop’s saved pages weren’t refreshed.', e)
  }
}

const liveProducts = () =>
  shopDb().from('products').select('*, variants:product_variants(id, name, glass, price, images, stock, position)').eq('active', true)

async function rows<T>(query: PromiseLike<{ data: unknown; error: unknown }>): Promise<T> {
  const { data, error } = await query
  if (error) throw error
  return data as T
}

const settingsRow = async () => (await rows<Record<string, unknown>[]>(shopDb().from('settings').select('*').limit(1)))[0] ?? null

// Rows as they are in the database; the shop works out the discount itself.
export async function catalogue() {
  const [products, glasses, settings] = await Promise.all([
    rows<Product[]>(liveProducts().order('featured', { ascending: false }).order('id')),
    rows<Record<string, unknown>[]>(shopDb().from('glasses').select('*').order('position').order('name')),
    settingsRow(),
  ])
  return { products, glasses, settings }
}

export type Item = ReturnType<typeof summary> & { updated: string }

// Each product as one item at the price shoppers pay today. With `glass`, the photos are of that glass.
export async function items(filter?: { slug: string; glass?: string | null } | { ids: number[] }): Promise<Item[]> {
  let query = liveProducts().order('id')
  if (filter && 'slug' in filter) query = query.eq('slug', filter.slug)
  else if (filter) query = query.in('id', filter.ids)
  const [products, settings] = await Promise.all([rows<Product[]>(query), settingsRow()])
  const sale = saleFromRow(settings)
  const glass = filter && 'slug' in filter ? filter.glass : null
  return products.map((p) => ({ ...summary(p, sale, glass), updated: p.updated_at }))
}
