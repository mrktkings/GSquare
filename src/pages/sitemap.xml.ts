// The pages Google should know about, with every live product and glass, so what's added in the
// admin is listed without a deploy.
import type { APIRoute } from 'astro'
import { PAGES } from '../data/pages.js'
import { type Item, items, keepCopy } from '../server/catalogue.ts'
import { shopDb } from '../server/db.ts'
import { site } from '../server/env.ts'

export const GET: APIRoute = async ({ cache }) => {
  let products: Item[] = []
  let glasses: { id: string }[] = []
  try {
    products = await items()
    glasses = ((await shopDb().from('glasses').select('id').order('position')).data ?? []) as { id: string }[]
    keepCopy(cache)
  } catch (e) {
    // Without the products the other pages are still worth listing.
    console.error('Sitemap: could not read the products.', e)
  }

  // Only collections with something in them.
  const pages = PAGES.filter((p) => p.sitemap !== false && (!p.category || products.some((x) => x.category === p.category)))
  const row = (path: string, updated?: string) =>
    `  <url><loc>${site()}${path}</loc>${updated ? `<lastmod>${updated.slice(0, 10)}</lastmod>` : ''}</url>`
  const rows = [
    ...pages.map((p) => row(p.path)),
    ...products.map((p) => row(`/products/${p.slug}`, p.updated)),
    ...glasses.map((g) => row(`/glass/${g.id}`)),
  ]
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${rows.join('\n')}\n</urlset>\n`,
    { headers: { 'Content-Type': 'application/xml; charset=utf-8' } },
  )
}
