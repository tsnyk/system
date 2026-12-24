import { mediaGet } from '@/apps/immich/server/routes'

export const runtime = 'nodejs'

type Context = { params: Promise<{ path: string[] }> }

/** Thumbnails, previews, originals and videos from Immich, for our own pages. */
export async function GET(request: Request, { params }: Context): Promise<Response> {
  return mediaGet(request, (await params).path)
}
