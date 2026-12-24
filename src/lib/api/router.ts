import { ZodError, type ZodType } from 'zod'

import { createApiGuard } from './guard'
import { ApiError, errorResponse, type Pagination } from './http'
import type { ApiKeyScope } from './keys'

const MAX_JSON_BYTES = 256 * 1024

export interface ApiContext {
  request: Request
  scope: ApiKeyScope
  /** values of the ":param" segments, in order */
  params: string[]
}
export type ApiHandler = (ctx: ApiContext) => Promise<Response>
/** Paths are relative to the API's base: `['books/:id', { GET, PATCH }]`. The first match wins. */
export type ApiRoutes = [path: string, methods: Record<string, ApiHandler>][]

interface ApiRouterOptions {
  /** app id, for the log and the authentication realm */
  app: string
  routes: ApiRoutes
  /** Turns the app's own errors into an answer; anything else unknown becomes a 500. */
  mapError?: (error: unknown) => ApiError | undefined
}

/**
 * Router for `/<app>/api/v1/…`. Every request needs the central API key, unknown paths and
 * methods included. Handlers that change data call `requireWrite` first.
 */
export function createApiRouter({ app, routes, mapError }: ApiRouterOptions) {
  const guard = createApiGuard(`${app}-api`)

  function toApiError(error: unknown, request: Request): ApiError {
    if (error instanceof ApiError) return error
    const mapped = mapError?.(error)
    if (mapped) return mapped
    if (error instanceof ZodError) {
      const details = error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      }))
      return new ApiError(400, 'BAD_REQUEST', 'Invalid request', details)
    }
    const path = new URL(request.url).pathname
    process.stderr.write(
      `${JSON.stringify({ level: 'error', app, msg: 'api_failed', path, err: String(error) })}\n`,
    )
    return new ApiError(500, 'INTERNAL_ERROR', 'An unexpected error occurred')
  }

  return async function handle(request: Request, segments: string[]): Promise<Response> {
    try {
      const scope = guard(request)
      for (const [path, methods] of routes) {
        const params = matchPath(path, segments)
        if (!params) continue
        const handler = methods[request.method === 'HEAD' ? 'GET' : request.method]
        if (!handler) {
          const allow = [...Object.keys(methods), ...(methods.GET ? ['HEAD'] : [])].join(', ')
          throw new ApiError(405, 'METHOD_NOT_ALLOWED', 'Method not allowed', undefined, {
            Allow: allow,
          })
        }
        return await handler({ request, scope, params })
      }
      throw new ApiError(404, 'NOT_FOUND', 'Unknown endpoint')
    } catch (error) {
      return errorResponse(toApiError(error, request))
    }
  }
}

function matchPath(path: string, segments: string[]): string[] | null {
  const parts = path.split('/')
  if (parts.length !== segments.length) return null
  const params: string[] = []
  for (const [i, part] of parts.entries()) {
    if (part.startsWith(':')) params.push(segments[i])
    else if (part !== segments[i]) return null
  }
  return params
}

export function requireWrite(scope: ApiKeyScope) {
  if (scope !== 'write') {
    throw new ApiError(
      403,
      'FORBIDDEN',
      'This key is read-only; use one from SYSTEM_API_WRITE_KEYS',
    )
  }
}

export function pagination(list: {
  page: number
  limit: number
  total: number
  totalPages: number
}): Pagination {
  return {
    page: list.page,
    limit: list.limit,
    totalDocs: list.total,
    totalPages: list.totalPages,
    hasNextPage: list.page < list.totalPages,
    hasPrevPage: list.page > 1,
  }
}

/** The body as bytes. Stops reading (413) as soon as it is larger than `maxBytes`. */
export async function readBytes(request: Request, maxBytes: number): Promise<Buffer> {
  const tooLarge = () => new ApiError(413, 'BAD_REQUEST', 'Request body too large')
  if (Number(request.headers.get('content-length')) > maxBytes) throw tooLarge()
  if (!request.body) return Buffer.alloc(0)

  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return Buffer.concat(chunks, size)
    size += value.byteLength
    if (size > maxBytes) {
      void reader.cancel().catch(() => {})
      throw tooLarge()
    }
    chunks.push(value)
  }
}

/** The JSON body, checked against `schema`. `empty` is what no body at all means, if it may be left out. */
export async function readBody<T>(
  request: Request,
  schema: ZodType<T>,
  empty?: unknown,
): Promise<T> {
  let body: unknown
  try {
    const bytes = await readBytes(request, MAX_JSON_BYTES)
    const missing = bytes.length === 0 && empty !== undefined
    body = missing ? empty : JSON.parse(new TextDecoder().decode(bytes))
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw new ApiError(400, 'BAD_REQUEST', 'The request body must be JSON')
  }
  return schema.parse(body)
}
