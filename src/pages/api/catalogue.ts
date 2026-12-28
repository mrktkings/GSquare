// Every live product, the glass library and the shop's settings, read by the shop
// (src/store/CatalogContext.jsx). Amplify keeps a copy near shoppers (src/server/catalogue.ts).
// With ?fresh= it's read from the database there and then: the checkout asks for that.
import type { APIRoute } from 'astro'
import { catalogue, keepCopy } from '../../server/catalogue.ts'
import { json } from '../../server/http.ts'

export const GET: APIRoute = async ({ url, cache }) => {
  try {
    const body = JSON.stringify(await catalogue())
    if (url.searchParams.has('fresh')) {
      return new Response(body, { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
    }
    keepCopy(cache)
    return new Response(body, { headers: { 'Content-Type': 'application/json' } })
  } catch (e) {
    console.error('The catalogue didn’t load.', e)
    return json({ error: 'The shop didn’t load. Please try again.' }, 503)
  }
}
