import { ApiError, jsonResponse } from '@/lib/api/http'
import {
  createApiRouter,
  pagination,
  readBody,
  requireWrite,
  type ApiRoutes,
} from '@/lib/api/router'

import { DuplicateIsbnError, type BooksRepo } from '../db/books'
import { DuplicateTermError } from '../db/terms'
import { InvalidIsbnError, UnsupportedLinkError, type DiscoveryService } from '../discovery/service'
import { validateIsbn } from '../isbn'
import {
  bookCreateSchema,
  bookIdSchema,
  bookListSchema,
  bookPatchSchema,
  isbnSearchSchema,
  linkSearchSchema,
  termInputSchema,
  titleSearchSchema,
} from '../schema'
import { termsRepo } from '../service'
import type { ProviderInfo, TermKind } from '../types'

export interface BooksApiDeps {
  repo: BooksRepo
  getDiscovery: () => DiscoveryService
  listProviders: () => Promise<ProviderInfo[]>
}

/** `/-/books/api/v1/…`: see docs/books/API.md. Every route needs the central API key. */
export function createBooksApi({ repo, getDiscovery, listProviders }: BooksApiDeps) {
  const ok = (request: Request, data: unknown, status = 200) =>
    jsonResponse(request, { data }, { maxAge: 0, cacheable: false, status })

  const termRoutes = (kind: TermKind, path: string): ApiRoutes => {
    const notFound = kind === 'category' ? 'Category not found' : 'Tag not found'
    return [
      [
        path,
        {
          GET: async ({ request }) => ok(request, await termsRepo.list(kind)),
          POST: async ({ request, scope }) => {
            requireWrite(scope)
            const { name } = await readBody(request, termInputSchema)
            return ok(request, await termsRepo.create(kind, name), 201)
          },
        },
      ],
      [
        `${path}/:id`,
        {
          PATCH: async ({ request, scope, params }) => {
            requireWrite(scope)
            const id = parseId(params[0], notFound)
            const { name } = await readBody(request, termInputSchema)
            const term = await termsRepo.rename(kind, id, name)
            if (!term) throw new ApiError(404, 'NOT_FOUND', notFound)
            return ok(request, term)
          },
          DELETE: async ({ request, scope, params }) => {
            requireWrite(scope)
            if (!(await termsRepo.delete(kind, parseId(params[0], notFound)))) {
              throw new ApiError(404, 'NOT_FOUND', notFound)
            }
            return ok(request, { deleted: true })
          },
        },
      ],
    ]
  }

  const routes: ApiRoutes = [
    [
      'books',
      {
        GET: async ({ request }) => {
          const query = Object.fromEntries(new URL(request.url).searchParams)
          const list = await repo.list(bookListSchema.parse(query))
          return jsonResponse(
            request,
            { data: list.books, pagination: pagination(list) },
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
    ['series', { GET: async ({ request }) => ok(request, await repo.series()) }],
    ['facets', { GET: async ({ request }) => ok(request, await repo.facets()) }],
    ...termRoutes('category', 'categories'),
    ...termRoutes('tag', 'tags'),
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

  return createApiRouter({ app: 'books', routes, mapError })
}

function parseId(value: string, notFound: string): number {
  const id = bookIdSchema.safeParse(value)
  if (!id.success) throw new ApiError(404, 'NOT_FOUND', notFound)
  return id.data
}
const bookId = (value: string) => parseId(value, 'Book not found')
const bookNotFound = () => new ApiError(404, 'NOT_FOUND', 'Book not found')

function mapError(error: unknown): ApiError | undefined {
  if (error instanceof InvalidIsbnError)
    return new ApiError(400, 'BAD_REQUEST', error.validationMessage)
  if (error instanceof UnsupportedLinkError) return new ApiError(400, 'BAD_REQUEST', error.message)
  if (error instanceof DuplicateIsbnError) {
    return new ApiError(409, 'CONFLICT', error.message, { existing: error.existing })
  }
  if (error instanceof DuplicateTermError) return new ApiError(409, 'CONFLICT', error.message)
}
