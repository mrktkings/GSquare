// The site's settings and keys: Amplify → the app → Environment variables
// (store-guide/keys.md lists them). Only server code reads them.

export const optional = (name: string) => process.env[name]?.trim() || ''

export function env(name: string): string {
  const value = optional(name)
  if (!value) throw new Error(`${name} is missing. Add it in Amplify → Environment variables.`)
  return value
}

// The site's address, for links in emails and the sitemap. Until
// GSQUARE_SITE_URL is set it's the address Amplify gave the site.
export const site = () =>
  (optional('GSQUARE_SITE_URL') || optional('AMPLIFY_APP_URL') || 'https://gsquarehomedecor.com').replace(/\/+$/, '')
