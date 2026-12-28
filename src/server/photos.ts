// The shop's photos, in one private Amazon S3 bucket connected to the site in Amplify →
// Integrations (store-guide/going-live.md). Amplify sets BUCKET_NAME and BUCKET_REGION.
//   products/  photos uploaded in the admin, shown to everyone at /photos/<name>
//   projects/  photos and drawings customers send with a custom request, for admins only
// On your own computer (npm run dev) they're files in .local/ instead.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { GetObjectCommand, NoSuchKey, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { env, optional } from './env.ts'

const localFolder = () => (import.meta.env.DEV ? optional('GSQUARE_LOCAL_FOLDER') : '')
export const storageReady = () => !!optional('BUCKET_NAME') || !!localFolder()

let client: S3Client | undefined
const s3 = () => (client ??= new S3Client({ region: env('BUCKET_REGION') }))

const TYPES: Record<string, string> = { webp: 'image/webp', jpg: 'image/jpeg' }
export const typeOf = (name: string) => TYPES[name.split('.').pop() ?? '']

export const productKey = (name: string) => `products/${name}`
export const projectKey = (request: string, n: number | string) => `projects/${request}/${n}.jpg`

export const isJpeg = (b: Uint8Array) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff
export const isWebp = (b: Uint8Array) =>
  String.fromCharCode(...b.subarray(0, 4)) === 'RIFF' && String.fromCharCode(...b.subarray(8, 12)) === 'WEBP'

export async function savePhoto(key: string, body: Uint8Array, type: string) {
  if (localFolder()) {
    const path = join(localFolder(), 'photos', key)
    await mkdir(dirname(path), { recursive: true })
    return writeFile(path, body)
  }
  await s3().send(new PutObjectCommand({ Bucket: env('BUCKET_NAME'), Key: key, Body: body, ContentType: type }))
}

// The photo, or null if there isn't one.
export async function readPhoto(key: string): Promise<Uint8Array<ArrayBuffer> | null> {
  if (localFolder()) {
    return readFile(join(localFolder(), 'photos', key)).then((b) => new Uint8Array(b), () => null)
  }
  try {
    const { Body } = await s3().send(new GetObjectCommand({ Bucket: env('BUCKET_NAME'), Key: key }))
    return Body ? ((await Body.transformToByteArray()) as Uint8Array<ArrayBuffer>) : null
  } catch (e) {
    if (e instanceof NoSuchKey) return null
    throw e
  }
}
