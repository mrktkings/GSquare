// npm run dev: opens the site on this computer at http://localhost:4321.
//
// Without .env.local it starts its own small database first (scripts/local/), with sample prices
// and orders, so the shop and the admin can be tried without an AWS account. Everything it saves
// is in .local/. To start over: npm run dev -- --fresh
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const args = process.argv.slice(2)
if (existsSync(join(root, '.env.local'))) process.loadEnvFile(join(root, '.env.local'))

let backend
if (!process.env.AMPLIFY_BACKEND_URL) {
  const { startBackend } = await import('./local/backend.mjs')
  const { LOCAL_ADMIN } = await import('./local/sample.mjs')
  const folder = join(root, '.local')
  backend = await startBackend({ folder, port: 54329, fresh: args.includes('--fresh') })
  Object.assign(process.env, {
    AMPLIFY_BACKEND_URL: backend.url,
    AMPLIFY_BACKEND_PUBLISHABLE_KEY: 'local',
    // Amplify's own stand-in identity for a local backend; not a real key.
    AWS_ACCESS_KEY_ID: 'LOCALDEVPLACEHOLDER',
    AWS_SECRET_ACCESS_KEY: 'local-dev-placeholder',
    GSQUARE_LOCAL_FOLDER: folder,
    GSQUARE_SITE_URL: 'http://localhost:4321',
  })
  delete process.env.AWS_PROFILE
  console.log(`\nLocal database with sample data. Admin: http://localhost:4321/admin\n  ${LOCAL_ADMIN.email} / ${LOCAL_ADMIN.password}\n`)
}

const astro = spawn(process.execPath, [join(root, 'node_modules/astro/bin/astro.mjs'), 'dev', ...args.filter((a) => a !== '--fresh')], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, ASTRO_TELEMETRY_DISABLED: '1' },
})
const stop = () => astro.kill()
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
astro.on('exit', async (code) => {
  await backend?.close()
  process.exit(code ?? 0)
})
