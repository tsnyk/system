import { ApiError, jsonResponse } from '@/lib/api/http'
import {
  createApiRouter,
  pagination,
  readBody,
  requireWrite,
  type ApiHandler,
  type ApiRoutes,
} from '@/lib/api/router'

import type { addTransaction, deleteTransaction } from '../db/transactions'
import { FinanceError, userMessage } from '../errors'
import { idSchema, monthSchema, strictTransactionQuerySchema, transactionSchema } from '../schema'
import type * as service from '../service'

export interface FinanceApiDeps extends Pick<
  typeof service,
  'getOverview' | 'getPurchases' | 'listAccounts' | 'listCategories' | 'listTransactions'
> {
  addTransaction: typeof addTransaction
  deleteTransaction: typeof deleteTransaction
}

/** `/-/finance/api/v1/…`: see docs/finance/API.md. */
export function createFinanceApi(deps: FinanceApiDeps) {
  const ok = (request: Request, data: unknown, status = 200) =>
    jsonResponse(request, { data }, { maxAge: 0, cacheable: false, status })

  const routes: ApiRoutes = [
    [
      'overview',
      {
        GET: async ({ request }) => {
          const month = new URL(request.url).searchParams.get('month') || undefined
          return ok(request, await deps.getOverview(monthSchema.optional().parse(month)))
        },
      },
    ],
    [
      'transactions',
      {
        GET: async ({ request }) => {
          const query = Object.fromEntries(new URL(request.url).searchParams)
          const list = await deps.listTransactions(strictTransactionQuerySchema.parse(query))
          const { transactions, sumIn, sumOut } = list
          return jsonResponse(
            request,
            { data: { transactions, sumIn, sumOut }, pagination: pagination(list) },
            { maxAge: 0, cacheable: false },
          )
        },
        POST: async ({ request }) =>
          ok(request, await deps.addTransaction(await readBody(request, transactionSchema)), 201),
      },
    ],
    [
      'transactions/:id',
      {
        DELETE: async ({ request, params }) => {
          const id = idSchema.safeParse(params[0])
          if (!id.success || !(await deps.deleteTransaction(id.data))) {
            throw new ApiError(404, 'NOT_FOUND', 'Transaction not found')
          }
          return ok(request, { deleted: true })
        },
      },
    ],
    ['accounts', { GET: async ({ request }) => ok(request, await deps.listAccounts()) }],
    ['categories', { GET: async ({ request }) => ok(request, await deps.listCategories()) }],
    ['purchases', { GET: async ({ request }) => ok(request, await deps.getPurchases()) }],
  ]

  return createApiRouter({ app: 'finance', routes: routes.map(writeOnly), mapError })
}

/**
 * Reading needs a write key too: the read key is also used by public websites, and nobody who
 * gets hold of it there may see bank data.
 */
function writeOnly([path, methods]: ApiRoutes[number]): ApiRoutes[number] {
  const guarded = Object.entries(methods).map(([method, handler]): [string, ApiHandler] => [
    method,
    async (context) => {
      requireWrite(context.scope)
      return handler(context)
    },
  ])
  return [path, Object.fromEntries(guarded)]
}

function mapError(error: unknown): ApiError | undefined {
  if (error instanceof FinanceError) return new ApiError(400, 'BAD_REQUEST', error.message)
  // Zod errors are answered by the router, with the names of the fields.
  const message = error instanceof Error && error.name === 'ZodError' ? null : userMessage(error)
  if (message) return new ApiError(400, 'BAD_REQUEST', message)
}
