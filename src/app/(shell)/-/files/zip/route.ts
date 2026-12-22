import { PathError, normalizePath } from '@/apps/files/paths'
import { zipFolder } from '@/apps/files/service'
import { FilesError } from '@/apps/files/types'
import { getSession } from '@/auth/session'

export const runtime = 'nodejs'

/** A folder as a zip archive, for our own pages: ?path=… ("" for everything). */
export async function GET(request: Request): Promise<Response> {
  const session = await getSession()
  if (session.status !== 'ok')
    return text(session.status === 'signed-out' ? 401 : 403, 'Sign in again.')
  try {
    const { name, body } = await zipFolder(
      normalizePath(new URL(request.url).searchParams.get('path') ?? ''),
    )
    return new Response(body, {
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch (error) {
    if (error instanceof PathError) return text(400, error.message)
    if (error instanceof FilesError) return text(error.status, error.message)
    throw error
  }
}

const text = (status: number, message: string) =>
  new Response(message, {
    status,
    headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8' },
  })
