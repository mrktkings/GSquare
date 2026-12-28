// Only for building on a Windows PC (astro.config.mjs). While packing the site, the tracing
// library Amplify's adapter uses (@vercel/nft) takes "C:" for a folder of the site and reads
// the whole drive until the memory runs out. This tells it there's nothing there. Amplify
// builds on Linux, which never runs into this.
import { createRequire } from 'node:module'

const { CachedFileSystem } = createRequire(import.meta.url)('../node_modules/@vercel/nft/out/fs.js')
const { stat } = CachedFileSystem.prototype
CachedFileSystem.prototype.stat = function (path) {
  return /^[a-z]:$/i.test(path) ? Promise.resolve(null) : stat.call(this, path)
}
