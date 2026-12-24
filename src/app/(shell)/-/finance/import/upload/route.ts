import { parseStatement } from '@/apps/finance/statements'
import { createStatementUpload } from '@/apps/finance/imports/upload'

export const runtime = 'nodejs'

export const POST = createStatementUpload(parseStatement)
