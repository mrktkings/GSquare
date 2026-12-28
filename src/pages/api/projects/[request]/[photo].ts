// A photo a customer sent with a custom request, for the admin's Messages page.
// Admins only, and never kept by the browser or the edge.
import type { APIRoute } from 'astro'
import { isAdmin } from '../../../../server/db.ts'
import { json, TRY_AGAIN, UUID } from '../../../../server/http.ts'
import { projectKey, readPhoto, storageReady } from '../../../../server/photos.ts'

export const GET: APIRoute = async ({ request, params }) => {
  try {
    if (!(await isAdmin(request))) return json({ error: 'Admins only. Please sign in again.' }, 403)
    const n = /^([1-9])\.jpg$/.exec(params.photo ?? '')?.[1]
    const photo =
      n && UUID.test(params.request ?? '') && storageReady() ? await readPhoto(projectKey(params.request!, n)) : null
    if (!photo) return json({ error: 'Photo not found.' }, 404)
    return new Response(photo, { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, no-store' } })
  } catch (e) {
    console.error('A customer’s photo didn’t load.', e)
    return json({ error: TRY_AGAIN }, 500)
  }
}
