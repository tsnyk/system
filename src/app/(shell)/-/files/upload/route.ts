import { PathError, normalizePath } from '@/apps/files/paths'
import { uploadFile } from '@/apps/files/service'
import { streamChunks } from '@/apps/files/storage'
import { FilesError } from '@/apps/files/types'
import { isTrustedRequestOrigin } from '@/auth/origin'
import { getSession } from '@/auth/session'
import { getEnv } from '@/lib/env'

export const runtime = 'nodejs'

/**
 * One file from our own pages, as the raw request body: PUT ?folder=…&name=…[&conflict=…].
 * `name` may contain folders ("Trip/day 1/a.jpg"); they are created. Pages upload a folder as one
 * request per file, so each stays below the global request limit.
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

  const params = new URL(request.url).searchParams
  const conflict = params.get('conflict')
  const length = request.headers.get('content-length')
  try {
    const { node, created } = await uploadFile({
      folder: normalizePath(params.get('folder') ?? ''),
      name: params.get('name') ?? '',
      body: request.body ? streamChunks(request.body) : (async function* () {})(),
      declaredSize: length === null ? undefined : Number(length),
      conflict: conflict === 'replace' || conflict === 'fail' ? conflict : 'rename',
    })
    const { blob: _blob, ...data } = node
    void _blob
    return Response.json({ ok: true, data }, { status: created ? 201 : 200, headers: NO_STORE })
  } catch (error) {
    if (error instanceof PathError) return fail(400, error.message)
    if (error instanceof FilesError) return fail(error.status, error.message)
    console.error('Saving a file failed:', error)
    return fail(500, 'The file could not be saved. Please try again.')
  }
}

const NO_STORE = { 'Cache-Control': 'no-store' }

function fail(status: number, error: string) {
  return Response.json({ ok: false, error }, { status, headers: NO_STORE })
}
