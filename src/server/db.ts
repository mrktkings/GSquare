// The database, as the server sees it.
import { createClient } from '@aws-amplifygen3/backend-client-js'
import { fromNodeProviderChain } from '@aws-sdk/credential-providers'
import { env } from './env.ts'

const url = () => env('AMPLIFY_BACKEND_URL')
const key = () => env('AMPLIFY_BACKEND_PUBLISHABLE_KEY')

function once<T>(make: () => T) {
  let made: T | undefined
  return () => (made ??= make())
}

// Full access, past every row level security rule: only for work the caller is allowed to
// do, checked first. Amplify gives the site's own server the AWS identity it signs with.
export const db = once(() => createClient(url(), { awsCredentialsProvider: fromNodeProviderChain() }))

// What any visitor may read: live products and the shop's settings, never hidden products.
export const shopDb = once(() => createClient(url(), key()))

// Whether the request comes from a signed-in admin (the admins table). The database checks
// the sign-in token itself, so a made-up one gets nowhere.
export async function isAdmin(request: Request): Promise<boolean> {
  const token = request.headers.get('Authorization')?.replace(/^Bearer\s+/i, '')
  if (!token) return false
  const { data, error, status } = await createClient(url(), key(), { webTokenProvider: () => token }).rpc('is_admin')
  // The database being busy isn't the admin's sign-in failing.
  if (error && (status === 0 || status >= 500)) throw error
  return data === true
}
