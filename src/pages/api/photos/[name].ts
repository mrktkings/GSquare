// Saves a product photo from the admin (src/admin/images.js), which has already made it
// small. Admins only. The photo is then at /photos/<name>.
import { isAdmin } from '../../../server/db.ts'
import { json, post } from '../../../server/http.ts'
import { isJpeg, isWebp, productKey, savePhoto, storageReady, typeOf } from '../../../server/photos.ts'

const MAX_BYTES = 4 * 1024 * 1024
const NAME = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg)$/

export const { POST, ALL } = post('The photo didn’t upload. Please try again.', async (request, { params }) => {
  if (!(await isAdmin(request))) return json({ error: 'Admins only. Please sign in again.' }, 403)
  if (!storageReady()) {
    return json({ error: 'Photo storage isn’t connected yet (store-guide/going-live.md).', code: 'not_configured' }, 503)
  }
  const name = params.name ?? ''
  if (!NAME.test(name)) return json({ error: 'That isn’t a photo name.' }, 400)
  const bytes = new Uint8Array(await request.arrayBuffer())
  if (bytes.length > MAX_BYTES) return json({ error: 'That photo is too large.' }, 413)
  if (!(name.endsWith('.jpg') ? isJpeg(bytes) : isWebp(bytes))) return json({ error: 'That photo couldn’t be read.' }, 400)
  await savePhoto(productKey(name), bytes, typeOf(name))
  return json({ url: `/photos/${name}` })
})
