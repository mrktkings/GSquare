import type { APIContext, APIRoute } from 'astro'

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  })

// An address that only takes POST. Anything unexpected is logged (Amplify → Logs) and
// answered with `failure`, never with the error itself.
export function post(failure: string, handler: (request: Request, context: APIContext) => Promise<Response>) {
  const POST: APIRoute = async (context) => {
    try {
      return await handler(context.request, context)
    } catch (e) {
      console.error(`${context.url.pathname} failed.`, e)
      return json({ error: failure }, 500)
    }
  }
  const ALL: APIRoute = () => json({ error: 'Use POST.' }, 405)
  return { POST, ALL }
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const TRY_AGAIN = 'Something went wrong. Please try again.'
