import { statDisk, readDisk } from '@/apps/files/disk'
import { PathError } from '@/apps/files/paths'
import { fileResponse } from '@/apps/files/serve'
import { FilesError } from '@/apps/files/types'
import { getSession } from '@/auth/session'

export const runtime = 'nodejs'

/** A file of this machine's folder, for our own pages: ?path=…[&download=1]. Session only. */
export async function GET(request: Request): Promise<Response> {
  const session = await getSession()
  if (session.status !== 'ok') return empty(session.status === 'signed-out' ? 401 : 403)
  const params = new URL(request.url).searchParams
  try {
    const entry = await statDisk(params.get('path') ?? '')
    if (entry.kind !== 'file' || entry.size === null) return empty(404)
    const { absolute } = entry
    return fileResponse(
      request,
      {
        ...entry,
        kind: 'file',
        size: entry.size,
        mime: entry.mime ?? 'application/octet-stream',
        // Not a hash: size and time of the last change identify this version of the file.
        sha256: `${entry.size.toString(16)}-${new Date(entry.modifiedAt).getTime().toString(16)}`,
        blob: '',
        childCount: null,
        createdAt: entry.modifiedAt,
        updatedAt: entry.modifiedAt,
      },
      { download: params.get('download') === '1', read: (range) => readDisk(absolute, range) },
    )
  } catch (error) {
    if (error instanceof PathError) return empty(400)
    if (error instanceof FilesError) return empty(error.status)
    throw error
  }
}

export const HEAD = GET

const empty = (status: number) =>
  new Response(null, { status, headers: { 'Cache-Control': 'no-store' } })
