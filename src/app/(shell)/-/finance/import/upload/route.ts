import { parseStatement } from '@/apps/finance/statements'
import { createStatementUpload } from '@/apps/finance/upload'

export const runtime = 'nodejs'

export const POST = createStatementUpload(parseStatement)
