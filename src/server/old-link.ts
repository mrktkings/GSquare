// Answers the old website’s addresses in OLD_ADDRESSES (added in astro.config.mjs).
import type { APIRoute } from 'astro'
import { oldLink } from './old-links.ts'

export const prerender = false

export const ALL: APIRoute = ({ url, redirect }) => {
  const { to, status } = oldLink(url.pathname) ?? { to: '/', status: 302 }
  return redirect(to + url.search, status)
}
