import { dataGet, dataPost } from '@/apps/immich/server/routes'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type Context = { params: Promise<{ path: string[] }> }

/** Timeline, asset details, search and uploads, for our own pages. */
export async function GET(request: Request, { params }: Context): Promise<Response> {
  return dataGet(request, (await params).path)
}

export async function POST(request: Request, { params }: Context): Promise<Response> {
  return dataPost(request, (await params).path)
}
