// A product photo uploaded in the admin. Its name is never used again for another photo, so
// browsers and Amplify's edge can keep it for good.
import type { APIRoute } from 'astro'
import { productKey, readPhoto, storageReady, typeOf } from '../../server/photos.ts'

const NAME = /^[0-9a-f-]{36}\.(webp|jpg)$/

export const GET: APIRoute = async ({ params }) => {
  const name = params.name ?? ''
  const photo = NAME.test(name) && storageReady() ? await readPhoto(productKey(name)) : null
  if (!photo) return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } })
  return new Response(photo, {
    headers: {
      'Content-Type': typeOf(name),
      'Cache-Control': 'public, max-age=31536000, s-maxage=31536000, immutable',
    },
  })
}
