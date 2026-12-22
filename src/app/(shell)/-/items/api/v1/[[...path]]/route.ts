import { createItemsApi } from '@/apps/items/api/router'
import { openImage, saveImage } from '@/apps/items/images'
import { itemsRepo } from '@/apps/items/service'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const handle = createItemsApi({ repo: itemsRepo, saveImage, openImage })

/** All methods share one handler, so unknown paths and methods are authenticated too. */
async function handler(request: Request, { params }: { params: Promise<{ path?: string[] }> }) {
  const { path = [] } = await params
  return handle(request, path)
}

export const GET = handler
export const HEAD = handler
export const POST = handler
export const PUT = handler
export const PATCH = handler
export const DELETE = handler
export const OPTIONS = handler
