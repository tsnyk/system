import { streamChunks } from '@/apps/files/storage'
import { isTrustedRequestOrigin } from '@/auth/origin'
import { getSession } from '@/auth/session'
import { getEnv } from '@/lib/env'
import {
  BackgroundError,
  storeBackgroundImage,
  storeBackgroundVideo,
} from '@/system/background/files'

export const runtime = 'nodejs'

/**
 * Uploads a file for the background as the raw request body: PUT ?kind=image or ?kind=video. It is
 * streamed to disk. Nothing changes until the form is saved with the names this answers with.
 */
export async function PUT(request: Request): Promise<Response> {
  const allowedOrigin = new URL(getEnv().PUBLIC_SERVER_URL).origin
  if (
    !isTrustedRequestOrigin({ allowedOrigin, headers: request.headers, method: request.method })
  ) {
    return fail(403, 'Cross-origin request rejected.')
  }
  const session = await getSession()
  if (session.status === 'signed-out') return fail(401, 'Your session has ended. Sign in again.')
  if (session.status !== 'ok') return fail(403, 'You may not use this system.')

  const kind = new URL(request.url).searchParams.get('kind')
  if ((kind !== 'image' && kind !== 'video') || !request.body) return fail(400, 'Choose a file.')
  try {
    const body = streamChunks(request.body)
    const files =
      kind === 'image'
        ? await storeBackgroundImage(body)
        : { video: await storeBackgroundVideo(body) }
    return Response.json({ ok: true, files }, { status: 201, headers: NO_STORE })
  } catch (error) {
    if (error instanceof BackgroundError) return fail(error.status, error.message)
    console.error(
      JSON.stringify({ level: 'error', msg: 'background_upload_failed', err: String(error) }),
    )
    return fail(500, 'The file could not be saved. Please try again.')
  }
}

const NO_STORE = { 'Cache-Control': 'no-store' }

const fail = (status: number, error: string) =>
  Response.json({ ok: false, error }, { status, headers: NO_STORE })
