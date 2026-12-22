import { createFilesApi } from '@/apps/files/api/router'
import { deletePath, filesRepo, openStoredFile, uploadFile, zipFolder } from '@/apps/files/service'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const handle = createFilesApi({
  repo: filesRepo,
  uploadFile,
  deletePath,
  openStoredFile,
  zipFolder,
})

/** All methods share one handler, so unknown paths and methods are authenticated too. */
async function handler(request: Request) {
  return handle(request)
}

export const GET = handler
export const HEAD = handler
export const POST = handler
export const PUT = handler
export const PATCH = handler
export const DELETE = handler
export const OPTIONS = handler
