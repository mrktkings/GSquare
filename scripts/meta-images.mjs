// Runs before each build (package.json → build).
//
// Meta's catalogue and some link previews only take JPEG or PNG photos, and the photos in
// public/media/products are WebP. This writes a JPEG copy next to each one, which product pages
// then point at. They're made on the build machine, so they never go into git.
// Photos uploaded in the admin get their JPEG copy when they're uploaded (src/admin/images.js).
import { existsSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'

const dir = join(import.meta.dirname, '..', 'public', 'media', 'products')
const jobs = readdirSync(dir, { recursive: true })
  .filter((name) => name.endsWith('.webp') && !name.endsWith('.s.webp'))
  .map((name) => [join(dir, name), join(dir, name.replace(/\.webp$/, '.jpg'))])
  .filter(([from, to]) => !existsSync(to) || statSync(to).mtimeMs < statSync(from).mtimeMs)
const count = jobs.length

// A few at a time: the build machine (and this PC) are short on memory.
await Promise.all(
  Array.from({ length: 6 }, async () => {
    while (jobs.length) {
      const [from, to] = jobs.shift()
      await sharp(from).flatten({ background: '#ffffff' }).resize(1080, 1080, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 80 }).toFile(to)
    }
  }),
)
console.log(`meta-images: wrote ${count} JPEG copies of product photos.`)
