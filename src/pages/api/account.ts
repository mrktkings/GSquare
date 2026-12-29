// The customer's account. GET answers who's logged in, with their orders. POST does one thing:
//   { do: 'code', email }                       emails a 6-digit code, answers { id }
//   { do: 'login', id, email, code, wishlist }  checks it and logs this browser in
//   { do: 'address', address }  { do: 'wish', variant, on }  { do: 'logout' }
import type { APIRoute } from 'astro'
import { account, keep, logOut, newToken, sha256 } from '../../server/account.ts'
import { clip, readAddress } from '../../server/address.ts'
import { db } from '../../server/db.ts'
import { send } from '../../server/email.ts'
import { optional, site } from '../../server/env.ts'
import { json, post, TRY_AGAIN, UUID } from '../../server/http.ts'
import { loginEmail } from '../../server/login-email.ts'

const show = (a: Awaited<ReturnType<typeof account>>) => {
  if (!a) return null
  const { id, ...rest } = a
  return rest
}

export const GET: APIRoute = async ({ cookies }) => {
  try {
    return json({ customer: show(await account(cookies)) })
  } catch (e) {
    console.error('/api/account failed.', e)
    return json({ error: TRY_AGAIN }, 500)
  }
}

const hashOf = (email: string, code: string) => sha256(`${email}|${code}`)

export const { POST } = post(TRY_AGAIN, async (req, { cookies }) => {
  // Another website can't send JSON here with the customer's cookie; it could send a plain form.
  if (!req.headers.get('Content-Type')?.startsWith('application/json')) return json({ error: TRY_AGAIN }, 415)
  const body = await req.json().catch(() => ({}))
  const email = clip(body.email, 200).toLowerCase()

  if (body.do === 'code') {
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: 'Enter a valid email address.', field: 'email' }, 400)
    const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, '0')
    const { data: id, error } = await db().rpc('start_login', { p_email: email, p_code_hash: await hashOf(email, code) })
    if (error?.message === 'too_many_codes') return json({ error: 'We’ve sent several codes already. Use the newest one, or try again in an hour.' }, 429)
    if (error) throw error
    try {
      const { data: store } = await db().from('settings').select('store_email').single()
      await send({ to: email, bcc: [], replyTo: store?.store_email ?? 'support@gsquarehomedecor.com', ...loginEmail(code, site()) })
    } catch (e) {
      console.error('The login code wasn’t sent.', e)
      await db().from('login_codes').delete().eq('id', id)
      return json({ error: 'We couldn’t send the code just now. Please try again later. You can still order without logging in.' }, 502)
    }
    // On your own computer no email is sent, so the page shows the code. Never in a build.
    return json(import.meta.env.DEV && optional('GSQUARE_LOCAL_FOLDER') ? { id, pretendCode: code } : { id })
  }

  if (body.do === 'login') {
    const code = clip(body.code, 20).replace(/\D/g, '')
    if (code.length !== 6 || !UUID.test(body.id ?? '')) return json({ error: 'Enter the 6 digits from the email.' }, 400)
    const token = newToken()
    const wishlist = Array.isArray(body.wishlist) ? body.wishlist.filter((w: unknown) => typeof w === 'string' && w.length <= 80).slice(0, 200) : []
    const { data, error } = await db().rpc('finish_login', { p_id: body.id, p_code_hash: await hashOf(email, code), p_token_hash: await sha256(token), p_wishlist: wishlist })
    if (error) throw error
    if (!data.ok) {
      return json(data.reason === 'wrong' ? { error: 'That isn’t the right code. Check the email and try again.' } : { error: 'That code has ended. Ask for a new one.', ended: true }, 400)
    }
    keep(cookies, token)
    const { data: customer, error: readError } = await db().rpc('customer_account', { p_token_hash: await sha256(token) })
    if (readError) throw readError
    return json({ customer: show(customer) })
  }

  if (body.do === 'logout') {
    await logOut(cookies)
    return json({ customer: null })
  }

  const customer = await account(cookies)
  if (!customer) return json({ error: 'You’ve been logged out. Please log in again.', loggedOut: true }, 401)

  if (body.do === 'address') {
    const address = readAddress(body.address)
    if (Array.isArray(address)) return json({ error: address[1], field: address[0] }, 400)
    const { error } = await db().from('customers').update({ address }).eq('id', customer.id)
    if (error) throw error
    return json({ address })
  }
  if (body.do === 'wish') {
    const { error } = await db().rpc('set_wish', { p_customer: customer.id, p_variant: clip(body.variant, 80), p_on: body.on === true })
    if (error) throw error
    return json({ ok: true })
  }
  return json({ error: TRY_AGAIN }, 400)
})
