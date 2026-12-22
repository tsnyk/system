import { PathError, normalizePath } from '@/apps/files/paths'
import { fileResponse } from '@/apps/files/serve'
import { openStoredFile } from '@/apps/files/service'
import { FilesError } from '@/apps/files/types'
import { getSession } from '@/auth/session'

export const runtime = 'nodejs'

/** A file's bytes for our own pages: ?path=…[&download=1]. API clients use /-/files/api/v1/raw/<path>. */
export async function GET(request: Request): Promise<Response> {
  const session = await getSession()
  if (session.status !== 'ok') return empty(session.status === 'signed-out' ? 401 : 403)
  const params = new URL(request.url).searchParams
  try {
    const file = await openStoredFile(normalizePath(params.get('path') ?? ''))
    return fileResponse(request, file, { download: params.get('download') === '1' })
  } catch (error) {
    if (error instanceof PathError) return empty(400)
    if (error instanceof FilesError) return empty(error.status)
    throw error
  }
}

export const HEAD = GET

const empty = (status: number) =>
  new Response(null, { status, headers: { 'Cache-Control': 'no-store' } })
