import { monitorsRepo } from '@/apps/status/engine'
import { createPushHandler } from '@/apps/status/push'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const handle = createPushHandler(monitorsRepo)

/** Public: the token in the address is the key. See docs/status/API.md. */
async function handler(request: Request, { params }: { params: Promise<{ token: string }> }) {
  return handle(request, (await params).token)
}

export const GET = handler
export const POST = handler
