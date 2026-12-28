import { env } from './env.ts'

export const RAZORPAY = {
  keyId: () => env('GSQUARE_RAZORPAY_KEY_ID'),
  keySecret: () => env('GSQUARE_RAZORPAY_KEY_SECRET'),
  webhookSecret: () => env('GSQUARE_RAZORPAY_WEBHOOK_SECRET'),
}

const encoder = new TextEncoder()

export async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(message))
  return [...new Uint8Array(signature)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

// Compares every character so the time taken doesn't hint at how much matched.
export function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

// Razorpay counts US dollars in cents, as the database does.
export async function createRazorpayOrder(cents: number, receipt: string, notes: Record<string, string>) {
  const auth = btoa(`${RAZORPAY.keyId()}:${RAZORPAY.keySecret()}`)
  const res = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ amount: cents, currency: 'USD', receipt, notes }),
    signal: AbortSignal.timeout(20_000),
  })
  if (!res.ok) throw new Error(`Razorpay ${res.status}: ${await res.text()}`)
  return (await res.json()) as { id: string; amount: number; currency: string }
}
