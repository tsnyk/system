import { ApiError } from '@/lib/api/http'
import { readBytes } from '@/lib/api/router'

import { MAX_IMAGE_BYTES } from '../images'

/** room for the multipart boundaries and headers around the photo */
const MULTIPART_OVERHEAD = 64 * 1024

/** The uploaded photo: field "file" of a multipart form, or the whole body. Throws `ApiError`. */
export async function readPhoto(request: Request): Promise<Buffer> {
  const contentType = request.headers.get('content-type') ?? ''
  const isForm = /^multipart\/form-data\b/i.test(contentType)
  const body = await readUpload(request, MAX_IMAGE_BYTES + (isForm ? MULTIPART_OVERHEAD : 0))
  const photo = isForm ? await formFile(body, contentType) : body
  if (photo.length === 0) throw new ApiError(400, 'BAD_REQUEST', 'Choose a photo to upload.')
  if (photo.length > MAX_IMAGE_BYTES) throw tooLarge()
  return photo
}

async function readUpload(request: Request, maxBytes: number): Promise<Buffer> {
  try {
    return await readBytes(request, maxBytes)
  } catch (error) {
    if (error instanceof ApiError) throw tooLarge()
    throw new ApiError(400, 'BAD_REQUEST', 'The upload was interrupted. Please try again.')
  }
}

async function formFile(body: Buffer, contentType: string): Promise<Buffer> {
  let file: FormDataEntryValue | null
  try {
    const form = new Response(new Uint8Array(body), { headers: { 'Content-Type': contentType } })
    file = (await form.formData()).get('file')
  } catch {
    throw new ApiError(400, 'BAD_REQUEST', 'Invalid upload.')
  }
  return file instanceof File ? Buffer.from(await file.arrayBuffer()) : Buffer.alloc(0)
}

function tooLarge() {
  const megabytes = Math.floor(MAX_IMAGE_BYTES / 1024 / 1024)
  return new ApiError(413, 'BAD_REQUEST', `This photo is too large. The limit is ${megabytes} MB.`)
}

/** File names are never reused, so browsers may keep photos for good. */
export function photoResponse(
  request: Request,
  { data, type }: { data: Buffer; type: string },
  headers: Record<string, string> = {},
): Response {
  return new Response(request.method === 'HEAD' ? null : new Uint8Array(data), {
    headers: {
      'Content-Type': type,
      'Content-Length': String(data.length),
      'Cache-Control': 'private, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
      ...headers,
    },
  })
}
