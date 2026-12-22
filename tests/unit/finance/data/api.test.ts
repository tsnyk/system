import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { createFinanceApi } from '@/apps/finance/api/router'
import { FinanceError } from '@/apps/finance/errors'
import { resetEnvCache } from '@/lib/env'

const READ = 'unit-read-secret-0123456789abcdef0123456789'
const WRITE = 'unit-write-secret-0123456789abcdef012345678'

beforeAll(() => {
  process.env.SYSTEM_API_WRITE_KEYS = WRITE
  resetEnvCache()
})
afterAll(() => {
  delete process.env.SYSTEM_API_WRITE_KEYS
  resetEnvCache()
})

const deps = {
  getOverview: vi.fn(async () => ({ month: '2026-11' })),
  getPurchases: vi.fn(async () => ({})),
  listAccounts: vi.fn(async () => []),
  listCategories: vi.fn(async () => []),
  listTransactions: vi.fn(async () => ({
    transactions: [],
    total: 0,
    sumIn: '0.00',
    sumOut: '0.00',
    page: 1,
    limit: 50,
    totalPages: 1,
  })),
  addTransaction: vi.fn(async (input: object) => ({ id: 1, ...input })),
  deleteTransaction: vi.fn(async (id: number) => {
    if (id === 2) throw new FinanceError('From a statement.')
    return id === 1
  }),
}
const api = createFinanceApi(deps as never)

async function call(method: string, path: string, key: string | null = WRITE, body?: object) {
  const url = new URL(`https://system.test/-/finance/api/v1/${path}`)
  const request = new Request(url, {
    method,
    headers: key ? { authorization: `Bearer ${key}` } : {},
    body: body && JSON.stringify(body),
  })
  return api(request, url.pathname.split('/').slice(5))
}

describe('finance API', () => {
  it('needs a write key for everything, reading included', async () => {
    for (const [method, path] of [
      ['GET', 'overview'],
      ['HEAD', 'overview'],
      ['GET', 'transactions'],
      ['GET', 'accounts'],
      ['GET', 'categories'],
      ['GET', 'purchases'],
      ['POST', 'transactions'],
      ['DELETE', 'transactions/1'],
    ]) {
      expect((await call(method, path, null)).status, `${method} ${path}`).toBe(401)
      expect((await call(method, path, READ)).status, `${method} ${path}`).toBe(403)
    }
    for (const dep of Object.values(deps)) expect(dep).not.toHaveBeenCalled()
    for (const path of ['overview', 'transactions', 'accounts', 'categories', 'purchases']) {
      expect((await call('GET', path)).status, path).toBe(200)
    }
  })

  it('checks input and answers known errors', async () => {
    expect((await call('GET', 'overview?month=2026-13')).status).toBe(400)
    expect((await call('GET', 'transactions?direction=up')).status).toBe(400)
    expect((await call('POST', 'transactions', WRITE, { amount: '1' })).status).toBe(400)
    const input = { date: '2026-11-01', amount: '-5', description: 'Tea' }
    expect((await call('POST', 'transactions', WRITE, input)).status).toBe(201)
    expect((await call('DELETE', 'transactions/1')).status).toBe(200)
    expect((await call('DELETE', 'transactions/3')).status).toBe(404)
    const refused = await call('DELETE', 'transactions/2')
    expect(refused.status).toBe(400)
    expect(await refused.json()).toMatchObject({ error: { message: 'From a statement.' } })
  })
})
