import { sendAsAdmin } from '../lib/backend.js'
import { encode, onWhite, shrink } from '../lib/photo.js'

// Uploads one photo and returns its address. Files are never overwritten or deleted, so old
// orders that show a photo keep working after a product changes.
//
// The site shows WebP. Emails, link previews and Meta's catalogue need JPEG, and are pointed at
// a JPEG under the same name (src/lib/productMeta.js), so every photo goes up as both.
// Older Safari can't write WebP and quietly hands back a PNG; there the JPEG is the photo.
export async function uploadPhoto(file, { square = 0 } = {}) {
  let canvas = await shrink(file, 1600)
  if (square) {
    // The middle of the photo, for a glass swatch.
    const side = Math.min(canvas.width, canvas.height)
    const out = document.createElement('canvas')
    out.width = out.height = Math.min(square, side)
    out.getContext('2d').drawImage(canvas, (canvas.width - side) / 2, (canvas.height - side) / 2, side, side, 0, 0, out.width, out.height)
    canvas = out
  }
  const name = crypto.randomUUID()
  const [webp, jpeg] = await Promise.all([encode(canvas, 'image/webp', 0.85), encode(onWhite(canvas), 'image/jpeg', 0.86)])
  // The JPEG goes first, so a WebP photo never exists without its copy.
  const copy = await sendAsAdmin(`photos/${name}.jpg`, jpeg)
  if (webp?.type !== 'image/webp') return copy.url
  return (await sendAsAdmin(`photos/${name}.webp`, webp)).url
}
