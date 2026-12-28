// Photos are resized in the browser before they're uploaded, so a 10 MB phone photo goes
// up as a few hundred KB. Used by the admin (product photos) and the custom project form.

export function encode(canvas, type, quality) {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality))
}

export async function shrink(file, longSide = 1280) {
  let bitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new Error(`${file.name} isn’t a photo this browser can read. Use JPG, PNG or WebP.`)
  }
  const scale = Math.min(1, longSide / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return canvas
}

// JPEG can't be see-through: transparent parts would turn black, so they go on white.
export function onWhite(canvas) {
  const out = document.createElement('canvas')
  out.width = canvas.width
  out.height = canvas.height
  const ctx = out.getContext('2d')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, out.width, out.height)
  ctx.drawImage(canvas, 0, 0)
  return out
}

// A JPEG no bigger than `bytes`: a busy photo gives up a little sharpness to fit.
export async function jpegUnder(bytes, canvas) {
  for (const quality of [0.85, 0.75, 0.65, 0.5]) {
    const blob = await encode(canvas, 'image/jpeg', quality)
    if (blob.size <= bytes) return blob
  }
  return encode(canvas, 'image/jpeg', 0.35)
}
