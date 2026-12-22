import { createBooksApi } from '@/apps/books/api/router'
import { booksRepo, getDiscovery, listProviders } from '@/apps/books/service'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const handle = createBooksApi({ repo: booksRepo, getDiscovery, listProviders })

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
