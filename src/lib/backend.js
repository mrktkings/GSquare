import { createClient } from '@aws-amplifygen3/backend-client-js'
import { BACKEND_KEY, BACKEND_URL, configured, send } from './api.js'

// The Amplify database and login, for the admin only. Shoppers never download this file: they
// use api.js. What it may read and change is decided by the rules in migrations/.
export const backend = configured ? createClient(BACKEND_URL, BACKEND_KEY) : null

// Database calls answer { data, error }; this throws the error instead, so a page can wrap
// several calls in one try/catch.
export async function run(query) {
  const { data, error } = await query
  if (error) throw error
  return data
}

// Proof of who's signed in, for the server's admin-only addresses.
export async function signedIn() {
  const { data } = await backend.auth.token()
  return { Authorization: `Bearer ${data?.token ?? ''}` }
}

export const sendAsAdmin = async (name, body) => send(name, body, await signedIn())
