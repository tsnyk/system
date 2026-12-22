import { readPhoto } from '@/apps/items/api/photos'
import { ImageError, saveImage } from '@/apps/items/images'
import { isTrustedRequestOrigin } from '@/auth/origin'
import { getSession } from '@/auth/session'
import { ApiError } from '@/lib/api/http'
import { getEnv } from '@/lib/env'

export const runtime = 'nodejs'

/** Photo upload from our own pages: multipart field "file". Uploads can be aborted and retried. */
export async function POST(request: Request): Promise<Response> {
  const allowedOrigin = new URL(getEnv().PUBLIC_SERVER_URL).origin
  if (
    !isTrustedRequestOrigin({ allowedOrigin, headers: request.headers, method: request.method })
  ) {
    return fail(403, 'Cross-origin request rejected.')
  }
  const session = await getSession()
  if (session.status === 'signed-out') return fail(401, 'Your session has ended. Sign in again.')
  if (session.status !== 'ok') return fail(403, 'You may not use this system.')

  try {
    const data = await saveImage(await readPhoto(request))
    return Response.json({ ok: true, data }, { status: 201, headers: NO_STORE })
  } catch (error) {
    if (error instanceof ApiError) return fail(error.status, error.message)
    if (error instanceof ImageError) return fail(400, error.message)
    console.error('Saving a photo failed:', error)
    return fail(500, 'The photo could not be saved. Please try again.')
  }
}

const NO_STORE = { 'Cache-Control': 'no-store' }

function fail(status: number, error: string) {
  return Response.json({ ok: false, error }, { status, headers: NO_STORE })
}
