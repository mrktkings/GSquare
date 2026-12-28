// How the browser reaches the shop's data. Shoppers only ever need this small file; the
// admin's database client is in backend.js.
export const BACKEND_URL = import.meta.env.AMPLIFY_BACKEND_URL
export const BACKEND_KEY = import.meta.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY
export const configured = Boolean(BACKEND_URL && BACKEND_KEY)

const GENERIC = 'Something went wrong. Please try again.'

// Every live product, the glass library and the shop's settings. `fresh` reads them from the
// database there and then, instead of the copy Amplify keeps near shoppers (src/server/catalogue.ts).
export async function loadCatalogue({ fresh = false } = {}) {
  // no-cache: without it a returning shopper's browser first shows the copy it kept from their
  // last visit, up to a day old, with yesterday's prices.
  const res = await fetch(fresh ? `/api/catalogue?fresh=${Date.now()}` : '/api/catalogue', { cache: 'no-cache' })
  if (!res.ok) throw new Error(`The catalogue answered ${res.status}.`)
  return res.json()
}

// Sends something to the site's server (src/pages/api) and returns its answer, or throws with
// the server's own message. Extra fields it answered with (like code) ride along on the error.
export async function send(name, body, headers = {}) {
  let res
  try {
    const raw = body instanceof FormData || body instanceof Blob
    res = await fetch(`/api/${name}`, {
      method: 'POST',
      headers: raw ? headers : { 'Content-Type': 'application/json', ...headers },
      body: raw ? body : JSON.stringify(body),
    })
  } catch {
    throw new Error('You seem to be offline. Check your connection and try again.')
  }
  const answer = await res.json().catch(() => ({}))
  if (!res.ok) throw Object.assign(new Error(answer.error || GENERIC), answer, { status: res.status })
  return answer
}

// The database restarts now and then. A 503 that says when to come back means the request never
// ran, so it's safe to send again.
async function askDatabase(path, options) {
  for (let tries = 1; ; tries++) {
    const res = await fetch(BACKEND_URL + path, options)
    const wait = Number(res.headers.get('Retry-After'))
    if (res.status !== 503 || !(wait > 0) || tries === 4) return res
    await new Promise((resolve) => setTimeout(resolve, Math.min(wait, 5) * 1000))
  }
}

// Runs one of the database functions any visitor may call: order_page, promo_discount,
// send_message and subscribe (migrations/).
export async function rpc(name, args) {
  const res = await askDatabase(`/rest/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: BACKEND_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  })
  const answer = await res.json().catch(() => null)
  if (!res.ok) {
    const message = answer?.message === 'too_many_messages' ? 'We’ve had a lot of messages just now. Please try again in an hour.' : GENERIC
    throw Object.assign(new Error(message), { code: answer?.message, status: res.status })
  }
  return answer
}
