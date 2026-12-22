import sharp from 'sharp'

import { ApiError } from '@/lib/api/http'
import { readBytes } from '@/lib/api/router'

import type { StoredPhoto } from './db/devices'

export const MAX_PHOTO_BYTES = 15 * 1024 * 1024
const MAX_MEGAPIXELS = 64
const MAX_SIDE = 1200
/** room for the multipart boundaries and headers around the photo */
const MULTIPART_OVERHEAD = 64 * 1024

export class PhotoError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PhotoError'
  }
}

/** What the bytes say, whatever the file is called. Only these ever reach the decoder. */
export function detectPhotoType(data: Buffer): 'jpeg' | 'png' | 'gif' | 'webp' | 'avif' | null {
  const ascii = (start: number, end: number) => data.toString('latin1', start, end)
  if (data.length < 16) return null
  if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return 'jpeg'
  if (ascii(0, 8) === '\x89PNG\r\n\x1a\n') return 'png'
  if (/^GIF8[79]a$/.test(ascii(0, 6))) return 'gif'
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp'
  if (ascii(4, 8) === 'ftyp' && /avi[fs]/.test(ascii(8, Math.min(data.readUInt32BE(0), 256)))) {
    return 'avif'
  }
  return null
}

/** Any accepted photo as an upright WebP without metadata (photos contain GPS). */
export async function processPhoto(data: Buffer): Promise<StoredPhoto> {
  if (data.length === 0) throw new PhotoError('Choose a photo to upload.')
  if (data.length > MAX_PHOTO_BYTES)
    throw new PhotoError('This photo is too large. The limit is 15 MB.')
  if (!detectPhotoType(data)) throw new PhotoError('Use a JPEG, PNG, WebP, AVIF or GIF image.')
  try {
    const result = await sharp(data, {
      limitInputPixels: MAX_MEGAPIXELS * 1_000_000,
      failOn: 'error',
    })
      .autoOrient()
      .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer({ resolveWithObject: true })
    return { data: result.data, width: result.info.width, height: result.info.height }
  } catch (error) {
    if (/pixel limit/i.test(String(error))) {
      throw new PhotoError(`This photo is too large. The limit is ${MAX_MEGAPIXELS} megapixels.`)
    }
    throw new PhotoError('This image is damaged and cannot be read.')
  }
}

/** The uploaded photo: field "file" of a multipart form, or the whole body. Throws `ApiError`. */
export async function readPhotoUpload(request: Request): Promise<Buffer> {
  const contentType = request.headers.get('content-type') ?? ''
  const isForm = /^multipart\/form-data\b/i.test(contentType)
  let body: Buffer
  try {
    body = await readBytes(request, MAX_PHOTO_BYTES + (isForm ? MULTIPART_OVERHEAD : 0))
  } catch (error) {
    if (error instanceof ApiError)
      throw new ApiError(413, 'BAD_REQUEST', 'This photo is too large. The limit is 15 MB.')
    throw new ApiError(400, 'BAD_REQUEST', 'The upload was interrupted. Please try again.')
  }
  if (!isForm) return body
  try {
    const form = new Response(new Uint8Array(body), { headers: { 'Content-Type': contentType } })
    const file = (await form.formData()).get('file')
    return file instanceof File ? Buffer.from(await file.arrayBuffer()) : Buffer.alloc(0)
  } catch {
    throw new ApiError(400, 'BAD_REQUEST', 'Invalid upload.')
  }
}

/** The address changes with every new photo (`v`), so browsers may keep it. */
export function photoResponse(
  request: Request,
  photo: StoredPhoto,
  headers: Record<string, string> = {},
) {
  const versioned = new URL(request.url).searchParams.has('v')
  return new Response(request.method === 'HEAD' ? null : new Uint8Array(photo.data), {
    headers: {
      'Content-Type': 'image/webp',
      'Content-Length': String(photo.data.length),
      'Cache-Control': versioned ? 'private, max-age=31536000, immutable' : 'private, no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'",
      ...headers,
    },
  })
}
