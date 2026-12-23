import { fileResponse } from '@/apps/files/serve'
import { getSession } from '@/auth/session'
import { readBackground, statBackground } from '@/system/background-files'

export const runtime = 'nodejs'

const TYPES: Record<string, string> = { webp: 'image/webp', mp4: 'video/mp4', webm: 'video/webm' }

/** A file of the own background. For signed-in users only, unlike the icons under /branding. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ file: string }> },
): Promise<Response> {
  const session = await getSession()
  if (session.status !== 'ok') return empty(session.status === 'signed-out' ? 401 : 403)
  const { file } = await params
  const entry = await statBackground(file)
  if (!entry) return empty(404)
  return fileResponse(
    request,
    {
      kind: 'file',
      path: file,
      name: file,
      mime: TYPES[file.slice(file.lastIndexOf('.') + 1)],
      size: entry.size,
      // A file never changes under its random name.
      sha256: file,
      blob: '',
      childCount: null,
      createdAt: entry.modifiedAt,
      updatedAt: entry.modifiedAt,
    },
    {
      cache: 'private, max-age=31536000, immutable',
      read: (range) => readBackground(file, range),
    },
  )
}

export const HEAD = GET

const empty = (status: number) =>
  new Response(null, { status, headers: { 'Cache-Control': 'no-store' } })
