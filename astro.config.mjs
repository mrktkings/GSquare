import { existsSync } from 'node:fs'
import amplify from '@aws-amplifygen3/adapter-astro'
import { defineConfig, passthroughImageService } from 'astro/config'
import { PAGES } from './src/data/pages.js'
import { OLD_ADDRESSES } from './src/server/old-links.ts'

// Settings for running the site on your own computer (see .env.example). Amplify gives the
// real site its own.
if (existsSync('.env.local')) process.loadEnvFile('.env.local')

if (process.platform === 'win32') await import('./scripts/windows-build.mjs')

// Builds the pages in src/data/pages.js ahead of time, so they open at once, and keeps links
// to the previous website working.
const publicPages = {
  name: 'public-pages',
  hooks: {
    'astro:config:setup': ({ injectRoute }) => {
      for (const { path } of PAGES) {
        injectRoute({ pattern: path, entrypoint: './src/layouts/PublicPage.astro', prerender: true })
      }
      for (const pattern of OLD_ADDRESSES) {
        injectRoute({ pattern, entrypoint: './src/server/old-link.ts', prerender: false })
      }
    },
  },
}

// The backend's address and public key, for the browser. Both are safe to show: the
// database's own rules decide what each visitor can read.
const forBrowser = (name) => [`import.meta.env.${name}`, JSON.stringify(process.env[name] ?? '')]

export default defineConfig({
  output: 'server',
  adapter: amplify(),
  integrations: [publicPages],
  devToolbar: { enabled: false },
  // The photos are made the right size before they get here, so Astro's own resizing is left out.
  image: { service: passthroughImageService() },
  // Astro would refuse the custom project form whenever Amplify's edge changes the address it
  // sees. The one thing that relies on a cookie, the customer's account, has its own check
  // (src/pages/api/account.ts).
  security: { checkOrigin: false },
  vite: {
    define: Object.fromEntries(['AMPLIFY_BACKEND_URL', 'AMPLIFY_BACKEND_PUBLISHABLE_KEY'].map(forBrowser)),
    oxc: { jsx: { runtime: 'automatic', importSource: 'react' } },
  },
})
