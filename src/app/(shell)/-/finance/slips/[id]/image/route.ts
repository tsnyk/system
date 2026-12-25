import { slipImage } from '@/apps/finance/slips/upload'

export const runtime = 'nodejs'

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return slipImage((await params).id)
}
