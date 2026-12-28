// Takes a request from the Custom and trade page: the idea, a few details and up to 5 photos or
// drawings. It's saved with the Contact page messages (admin → Messages), and the photos go in the
// projects/ folder of the shop's S3 bucket, which only admins can open.
import { db } from '../../server/db.ts'
import { json, post } from '../../server/http.ts'
import { isJpeg, projectKey, savePhoto, storageReady } from '../../server/photos.ts'

const MAX_PHOTOS = 5
const MAX_PHOTO_BYTES = 3 * 1024 * 1024
// The questions the form asks (src/screens/Custom.jsx), in order.
const QUESTIONS = ['Company', 'Working on', 'Room', 'How many', 'Finish', 'Size', 'Needed by', 'Budget']

const clip = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

// The site turns every photo into a JPEG before sending it; anything else is refused.
async function readPhoto(file: File): Promise<Uint8Array | null> {
  if (file.size > MAX_PHOTO_BYTES) return null
  const bytes = new Uint8Array(await file.arrayBuffer())
  return isJpeg(bytes) ? bytes : null
}

export const { POST, ALL } = post('Your request didn’t go through. Please try again in a moment.', async (req) => {
  const form = await req.formData().catch(() => null)
  let raw: Record<string, unknown> | null = null
  try {
    raw = JSON.parse(String(form?.get('request')))
  } catch {
    // Handled below.
  }
  if (!form || !raw || typeof raw !== 'object') return json({ error: 'Something was missing. Please try again.' }, 400)

  const name = clip(raw.name, 120)
  const email = clip(raw.email, 200).toLowerCase()
  const message = clip(raw.message, 4000)
  if (!name) return json({ error: 'Enter your name.', field: 'name' }, 400)
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: 'Enter a valid email address.', field: 'email' }, 400)
  if (!message) return json({ error: 'Tell us a little about the project.', field: 'message' }, 400)

  const files = form.getAll('photos').filter((f): f is File => f instanceof File)
  if (files.length > MAX_PHOTOS) return json({ error: `Send up to ${MAX_PHOTOS} photos.` }, 400)
  const photos = await Promise.all(files.map(readPhoto))
  if (photos.some((p) => !p)) return json({ error: 'One of the photos couldn’t be read. Please try another.' }, 400)

  const answers = (raw.details ?? {}) as Record<string, unknown>
  const details = QUESTIONS.map((q) => [q, clip(answers[q], 200)]).filter(([, a]) => a)

  const { data: id, error } = await db().rpc('add_project', {
    p_name: name,
    p_email: email,
    p_phone: clip(raw.phone, 30),
    p_message: message,
    p_details: details,
  })
  if (error) {
    if (error.message === 'too_many_messages') return json({ error: 'We’ve had a lot of requests just now. Please try again in an hour.' }, 429)
    throw error
  }

  // The request is saved by now, so a photo that fails to upload never loses it; the page tells the
  // customer how many arrived. (None do until the bucket is connected.)
  const saved: string[] = []
  if (storageReady()) {
    const sent = await Promise.allSettled(photos.map((bytes, i) => savePhoto(projectKey(id, i + 1), bytes!, 'image/jpeg')))
    sent.forEach((r, i) => {
      if (r.status === 'fulfilled') saved.push(`${id}/${i + 1}.jpg`)
      else console.error(`Photo ${i + 1} of request ${id} wasn't saved.`, r.reason)
    })
  } else if (photos.length) {
    console.error('A project request came with photos, but no S3 bucket is connected (store-guide/going-live.md).')
  }

  let kept = saved.length
  if (saved.length) {
    const { error } = await db().from('messages').update({ photos: saved }).eq('id', id)
    if (error) {
      console.error(`Photos of request ${id} weren't linked to it.`, error)
      kept = 0
    }
  }
  return json({ ok: true, photos: kept })
})
