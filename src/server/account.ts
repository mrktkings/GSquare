// Who's logged in as a customer. The browser holds a random token in a cookie that scripts can't
// read; the database keeps only its hash. Nothing to do with the admin's login (db.ts).
import type { APIContext } from 'astro'
import { db } from './db.ts'

const COOKIE = 'gsquare_customer'
const DAYS = 90
const options = { path: '/', httpOnly: true, sameSite: 'lax', secure: !import.meta.env.DEV } as const

export async function sha256(text: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export const newToken = () => [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('')

export const keep = (cookies: APIContext['cookies'], token: string) => cookies.set(COOKIE, token, { ...options, maxAge: DAYS * 86400 })

const tokenHash = (cookies: APIContext['cookies']) => {
  const token = cookies.get(COOKIE)?.value
  return token && /^[0-9a-f]{64}$/.test(token) ? sha256(token) : null
}

// Everything their account page shows, or null when nobody is logged in.
export async function account(cookies: APIContext['cookies']) {
  const hash = await tokenHash(cookies)
  if (!hash) return null
  const { data, error } = await db().rpc('customer_account', { p_token_hash: hash })
  if (error) throw error
  return data as { id: string; email: string; address: object | null; wishlist: string[]; orders: object[] } | null
}

export async function logOut(cookies: APIContext['cookies']) {
  const hash = await tokenHash(cookies)
  cookies.delete(COOKIE, options)
  if (hash) await db().from('customer_sessions').delete().eq('token_hash', hash)
}
