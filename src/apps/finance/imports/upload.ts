import { isTrustedRequestOrigin } from '@/auth/origin'
import { getSession } from '@/auth/session'
import { ApiError } from '@/lib/api/http'
import { readBytes } from '@/lib/api/router'
import { getEnv } from '@/lib/env'

import { previewImport, saveImport } from '../db/imports'
import { FinanceError, logError, userMessage } from '../errors'
import { idSchema, importTargetSchema } from '../schema'
import type { parseStatement } from '../statements'
import { StatementError } from '../statements/errors'
import type { ImportTarget } from '../types'
import { fileHash } from './file-hash'

const MAX_FILE_BYTES = 15 * 1024 * 1024
/** room for the other fields and the multipart boundaries */
const MULTIPART_OVERHEAD = 64 * 1024

/**
 * Statement upload from our own pages: without a target it only shows what is in the file, with
 * one it reads the file again and saves the rows. The file and its password stay in memory.
 */
export function createStatementUpload(parse: typeof parseStatement) {
  return async function POST(request: Request): Promise<Response> {
    const allowedOrigin = new URL(getEnv().PUBLIC_SERVER_URL).origin
    if (
      !isTrustedRequestOrigin({ allowedOrigin, headers: request.headers, method: request.method })
    ) {
      return fail(403, 'Cross-origin request rejected.')
    }
    try {
      const session = await getSession()
      if (session.status === 'signed-out') {
        return fail(401, 'Your session has ended. Sign in again.', 'session')
      }
      if (session.status !== 'ok') return fail(403, 'You may not use this system.')

      const { name, bytes, password, target, accountId } = await readForm(request)
      // Before reading: a reader may take the bytes over.
      const hash = fileHash(bytes)
      const statement = await parse({ name, bytes, password })
      const data = target
        ? await saveImport(target, name, statement, hash)
        : await previewImport(statement, hash, accountId)
      return Response.json({ ok: true, data }, { headers: NO_STORE })
    } catch (error) {
      if (error instanceof ApiError) return fail(error.status, error.message)
      // Not a 5xx: Cloudflare replaces those with its own page, and the message is lost.
      if (error instanceof StatementError) return fail(422, error.message, error.code)
      const message = userMessage(error)
      if (message) return fail(422, message)
      logError('import_failed', error)
      return fail(500, 'The statement could not be read. Please try again.')
    }
  }
}

async function readForm(request: Request): Promise<{
  name: string
  bytes: Uint8Array
  password?: string
  target?: ImportTarget
  /** the account to compare a preview with */
  accountId?: number
}> {
  const tooLarge = () => new ApiError(413, 'BAD_REQUEST', 'This file is too large (limit: 15 MB).')
  const contentType = request.headers.get('content-type') ?? ''
  if (!/^multipart\/form-data\b/i.test(contentType)) throw new FinanceError('Choose a file.')

  let form: FormData
  try {
    // Read with a limit first; formData() alone would accept any size.
    const body = await readBytes(request, MAX_FILE_BYTES + MULTIPART_OVERHEAD)
    form = await new Response(new Uint8Array(body), {
      headers: { 'Content-Type': contentType },
    }).formData()
  } catch (error) {
    if (error instanceof ApiError) throw tooLarge()
    throw new ApiError(400, 'BAD_REQUEST', 'The upload was interrupted. Please try again.')
  }

  const file = form.get('file')
  if (!(file instanceof File) || file.size === 0) throw new FinanceError('Choose a file.')
  if (file.size > MAX_FILE_BYTES) throw tooLarge()
  const password = form.get('password')
  const target = form.get('target')
  const accountId = form.get('accountId')
  return {
    name: file.name,
    bytes: new Uint8Array(await file.arrayBuffer()),
    password: typeof password === 'string' && password ? password : undefined,
    target: target ? importTargetSchema.parse(parseJson(target)) : undefined,
    accountId: accountId ? idSchema.parse(accountId) : undefined,
  }
}

function parseJson(value: FormDataEntryValue): unknown {
  try {
    return JSON.parse(String(value))
  } catch {
    throw new FinanceError('Choose an account.')
  }
}

const NO_STORE = { 'Cache-Control': 'no-store' }

function fail(status: number, error: string, code?: string) {
  return Response.json({ ok: false, error, code }, { status, headers: NO_STORE })
}
