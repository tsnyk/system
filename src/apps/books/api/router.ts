import { ZodError, type ZodType } from 'zod'

import { createApiGuard } from '@/lib/api/guard'
import { ApiError, errorResponse, jsonResponse } from '@/lib/api/http'
import type { ApiKeyScope } from '@/lib/api/keys'

import { DuplicateIsbnError, type BooksRepo } from '../db/books'
import { InvalidIsbnError, UnsupportedLinkError, type DiscoveryService } from '../discovery/service'
import { validateIsbn } from '../isbn'
import { jsonLogger } from '../log'
import {
  bookCreateSchema,
  bookIdSchema,
  bookListSchema,
  bookPatchSchema,
  isbnSearchSchema,
  linkSearchSchema,
  titleSearchSchema,
} from '../schema'
import type { ProviderInfo } from '../types'

const MAX_BODY_BYTES = 256 * 1024

export interface BooksApiDeps {
  repo: BooksRepo
  getDiscovery: () => DiscoveryService
  listProviders: () => Promise<ProviderInfo[]>
}

interface Context {
  request: Request
  scope: ApiKeyScope
  params: string[]
}
type Handler = (ctx: Context) => Promise<Response>

/** `/books/api/v1/…`: see docs/books/API.md. Every route needs the central API key. */
export function createBooksApi({ repo, getDiscovery, listProviders }: BooksApiDeps) {
  const guard = createApiGuard('books-api')

  const ok = (request: Request, data: unknown, status = 200) =>
    jsonResponse(request, { data }, { maxAge: 0, cacheable: false, status })
  const bookNotFound = () => new ApiError(404, 'NOT_FOUND', 'Book not found')

  // ":param" segments are passed to the handler in order.
  const routes: [path: string, methods: Record<string, Handler>][] = [
    [
      'books',
      {
        GET: async ({ request }) => {
          const query = Object.fromEntries(new URL(request.url).searchParams)
          const list = await repo.list(bookListSchema.parse(query))
          const pagination = {
            page: list.page,
            limit: list.limit,
            totalDocs: list.total,
            totalPages: list.totalPages,
            hasNextPage: list.page < list.totalPages,
            hasPrevPage: list.page > 1,
          }
          return jsonResponse(
            request,
            { data: list.books, pagination },
            { maxAge: 0, cacheable: false },
          )
        },
        POST: async ({ request, scope }) => {
          requireWrite(scope)
          return ok(request, await repo.create(await readBody(request, bookCreateSchema)), 201)
        },
      },
    ],
    [
      'books/:id',
      {
        GET: async ({ request, params }) => {
          const book = await repo.get(bookId(params[0]))
          if (!book) throw bookNotFound()
          return ok(request, book)
        },
        PATCH: async ({ request, scope, params }) => {
          requireWrite(scope)
          const id = bookId(params[0])
          const book = await repo.update(id, await readBody(request, bookPatchSchema))
          if (!book) throw bookNotFound()
          return ok(request, book)
        },
        DELETE: async ({ request, scope, params }) => {
          requireWrite(scope)
          if (!(await repo.delete(bookId(params[0])))) throw bookNotFound()
          return ok(request, { deleted: true })
        },
      },
    ],
    ['isbn/:isbn', { GET: async ({ request, params }) => ok(request, validateIsbn(params[0])) }],
    ['metadata/providers', { GET: async ({ request }) => ok(request, await listProviders()) }],
    [
      'metadata/search',
      {
        POST: async ({ request }) =>
          ok(request, await getDiscovery().searchByIsbn(await readBody(request, isbnSearchSchema))),
      },
    ],
    [
      'metadata/search-by-link',
      {
        POST: async ({ request }) =>
          ok(request, await getDiscovery().searchByLink(await readBody(request, linkSearchSchema))),
      },
    ],
    [
      'metadata/search-by-title',
      {
        POST: async ({ request }) =>
          ok(
            request,
            await getDiscovery().searchByTitle(await readBody(request, titleSearchSchema)),
          ),
      },
    ],
  ]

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

function requireWrite(scope: ApiKeyScope) {
  if (scope !== 'write') {
    throw new ApiError(
      403,
      'FORBIDDEN',
      'This key is read-only; use one from SYSTEM_API_WRITE_KEYS',
    )
  }
}

function bookId(value: string): number {
  const id = bookIdSchema.safeParse(value)
  if (!id.success) throw new ApiError(404, 'NOT_FOUND', 'Book not found')
  return id.data
}

async function readBody<T>(request: Request, schema: ZodType<T>): Promise<T> {
  if (Number(request.headers.get('content-length')) > MAX_BODY_BYTES) {
    throw new ApiError(413, 'BAD_REQUEST', 'Request body too large')
  }
  let body: unknown
  try {
    body = await request.json()
  } catch {
    throw new ApiError(400, 'BAD_REQUEST', 'The request body must be JSON')
  }
  return schema.parse(body)
}

function toApiError(error: unknown, request: Request): ApiError {
  if (error instanceof ApiError) return error
  if (error instanceof InvalidIsbnError)
    return new ApiError(400, 'BAD_REQUEST', error.validationMessage)
  if (error instanceof UnsupportedLinkError) return new ApiError(400, 'BAD_REQUEST', error.message)
  if (error instanceof DuplicateIsbnError) {
    return new ApiError(409, 'CONFLICT', error.message, { existing: error.existing })
  }
  if (error instanceof ZodError) {
    const details = error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    }))
    return new ApiError(400, 'BAD_REQUEST', 'Invalid request', details)
  }
  jsonLogger.error('api_failed', { path: new URL(request.url).pathname, err: String(error) })
  return new ApiError(500, 'INTERNAL_ERROR', 'An unexpected error occurred')
}
