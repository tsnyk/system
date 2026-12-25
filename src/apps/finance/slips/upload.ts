import { isTrustedRequestOrigin } from '@/auth/origin'
import { getSession } from '@/auth/session'
import { getEnv } from '@/lib/env'

import { getSlipImage, isKnownSlip, queueUpload } from '../db/slips'
import { logError, userMessage } from '../errors'
import { fileHash } from '../imports/file-hash'
import { idSchema } from '../schema'
import { deletePicture, readPicture, savePicture } from './files'
import { fetchPreview } from './immich'
import { shrink } from './read'
import { readWaitingSlips } from './worker'

const MAX_BYTES = 15 * 1024 * 1024

const answer = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
const fail = (status: number, error: string) => answer({ ok: false, error }, status)

/** One picture as the body; its name is in the address. */
export async function uploadSlip(request: Request): Promise<Response> {
  try {
    const session = await getSession()
    if (session.status !== 'ok') return fail(401, 'Your session has ended. Sign in again.')
    const allowedOrigin = new URL(getEnv().PUBLIC_SERVER_URL).origin
    const { headers, method } = request
    if (!isTrustedRequestOrigin({ allowedOrigin, headers, method })) {
      return fail(403, 'This request did not come from this site.')
    }
    if (Number(headers.get('content-length')) > MAX_BYTES) {
      return fail(413, 'This picture is too large (limit: 15 MB).')
    }
    const bytes = new Uint8Array(await request.arrayBuffer())
    if (bytes.length > MAX_BYTES) return fail(413, 'This picture is too large (limit: 15 MB).')
    const name =
      (new URL(request.url).searchParams.get('name') ?? '')
        .replace(/\p{Cc}/gu, '')
        // Long numbers in names can be account numbers.
        .replace(/\d{7,}/g, (digits) => `x${digits.slice(-4)}`)
        .slice(0, 200) || 'Slip'
    const key = fileHash(bytes)
    if (await isKnownSlip(key)) return answer({ ok: true, known: true })
    const image = await shrink(bytes).catch(() => null)
    if (!image) return fail(415, 'This is not a picture that can be read.')
    const file = await savePicture(image)
    const added = await queueUpload(key, name, file).catch(async (error: unknown) => {
      await deletePicture(file)
      throw error
    })
    if (!added) await deletePicture(file)
    readWaitingSlips()
    return answer({ ok: true, known: !added })
  } catch (error) {
    const message = userMessage(error)
    if (message) return fail(409, message)
    logError('slip_upload_failed', error)
    return fail(500, 'Something went wrong. Please try again.')
  }
}

export async function slipImage(id: string): Promise<Response> {
  if ((await getSession()).status !== 'ok') return new Response(null, { status: 401 })
  const parsed = idSchema.safeParse(id)
  const slip = parsed.success ? await getSlipImage(parsed.data) : null
  let image: Uint8Array | 'gone' | null = slip?.file ? await readPicture(slip.file) : null
  if (slip?.assetId) image = await fetchPreview(slip.assetId).catch(() => null)
  if (!image || image === 'gone') return new Response(null, { status: 404 })
  return new Response(new Uint8Array(image), {
    headers: {
      'Content-Type': slip?.assetId ? 'image/jpeg' : 'image/webp',
      'Cache-Control': 'private, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
