// Headers for every page and API answer the server makes. Pages built ahead of time
// (src/data/pages.js) and files don't pass through here.
import { defineMiddleware } from 'astro:middleware'

export const onRequest = defineMiddleware(async ({ url }, next) => {
  const response = await next()
  response.headers.set('X-Content-Type-Options', 'nosniff')
  response.headers.set('X-Frame-Options', 'SAMEORIGIN')
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
  // Private pages: keep them out of Google.
  if (/^\/(admin|orders)(\/|$)/.test(url.pathname)) response.headers.set('X-Robots-Tag', 'noindex')
  return response
})
