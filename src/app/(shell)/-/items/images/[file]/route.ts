import { photoResponse } from '@/apps/items/api/photos'
import { openImage } from '@/apps/items/images'
import { getSession } from '@/auth/session'

export const runtime = 'nodejs'

/** A photo for our own pages; API clients use /-/items/api/v1/images/<file>. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ file: string }> },
): Promise<Response> {
  const session = await getSession()
  if (session.status !== 'ok') return empty(session.status === 'signed-out' ? 401 : 403)
  const image = await openImage((await params).file)
  return image ? photoResponse(request, image) : empty(404)
}

const empty = (status: number) =>
  new Response(null, { status, headers: { 'Cache-Control': 'no-store' } })
