import { createHash } from 'node:crypto'

import { Pool } from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  addTransactionAction,
  applyKeywordsAction,
  deleteAccountAction,
  deleteCategoryAction,
  deleteImportAction,
  deleteTransactionAction,
  matchPurchaseAction,
  pullPurchasesAction,
  removePurchaseAction,
  saveAccountAction,
  saveCategoryAction,
  saveSettingsAction,
  updateTransactionAction,
} from '@/apps/finance/actions'
import { saveImport } from '@/apps/finance/db/imports'
import { migrateFinance } from '@/apps/finance/db/migrations'
import { closeFinancePool, getFinancePool } from '@/apps/finance/db/pool'
import {
  getOverview,
  getPurchases,
  getTransactions,
  listAccounts,
  listCategories,
  listImports,
  listTransactions,
} from '@/apps/finance/service'
import { transactionQuerySchema } from '@/apps/finance/schema'
import { StatementError } from '@/apps/finance/statements/errors'
import type {
  FinanceResult,
  ParsedStatement,
  PurchaseSource,
  StatementRow,
  TransactionInput,
} from '@/apps/finance/types'
import { createStatementUpload } from '@/apps/finance/imports/upload'

const clerk = vi.hoisted(() => ({ userId: null as string | null }))
vi.mock('@clerk/nextjs/server', () => ({ auth: async () => ({ userId: clerk.userId }) }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
const apps = vi.hoisted(() => ({ books: [] as unknown[], items: [] as unknown[], broken: false }))
vi.mock('@/apps/books/purchases', () => ({
  listBookPurchases: async () => {
    if (apps.broken) throw new Error('books is down')
    return { purchases: apps.books, withoutPrice: 2 }
  },
}))
vi.mock('@/apps/items/purchases', () => ({
  listItemPurchases: async () => ({ purchases: apps.items, withoutPrice: 1 }),
}))

let pool: Pool

beforeAll(async () => {
  const admin = new Pool({ connectionString: process.env.DATABASE_URL })
  await admin.query('DROP SCHEMA IF EXISTS finance CASCADE')
  await admin.end()
  pool = await getFinancePool()
})
afterAll(closeFinancePool)

beforeEach(async () => {
  await pool.query('TRUNCATE finance.accounts, finance.purchases, finance.transactions CASCADE')
  await pool.query('UPDATE finance.settings SET auto_pull = true')
  Object.assign(apps, { books: [], items: [], broken: false })
  clerk.userId = 'user_allowed01'
})

const row = (amount: string, patch: Partial<StatementRow> = {}): StatementRow => ({
  date: '2026-11-01',
  time: null,
  amount,
  balance: null,
  type: null,
  description: 'Somebody',
  channel: null,
  ...patch,
})
const statement = (
  rows: StatementRow[],
  patch: Partial<ParsedStatement> = {},
): ParsedStatement => ({
  bank: 'kbank',
  accountLast4: '7890',
  currency: 'THB',
  from: null,
  to: null,
  openingBalance: null,
  closingBalance: null,
  rows,
  warnings: [],
  ...patch,
})
const newAccount = { name: 'Main', bank: 'kbank', last4: '7890', currency: 'THB' } as const
const importRows = (rows: StatementRow[]) =>
  saveImport({ newAccount }, 'nov.pdf', statement(rows), 'hash')

const manual = (patch: Partial<TransactionInput> = {}): TransactionInput => ({
  accountId: null,
  date: '2026-11-05',
  amount: '-100.00',
  currency: 'THB',
  description: 'Somebody',
  categoryId: null,
  note: null,
  ...patch,
})
const book = (refId: number, patch: Partial<PurchaseSource> = {}): PurchaseSource => ({
  kind: 'book',
  refId,
  title: `Book ${refId}`,
  amount: '100.00',
  currency: 'THB',
  boughtOn: '2026-11-05',
  ...patch,
})

async function done<T>(result: Promise<FinanceResult<T>>): Promise<T> {
  const answer = await result
  if (!answer.ok) throw new Error(answer.error)
  return answer.data
}
const list = (query: object = {}) => listTransactions(transactionQuerySchema.parse(query))
const category = async (name: string) =>
  (await listCategories()).find((entry) => entry.name === name)!

describe('migrations', () => {
  it('are safe to run twice, also at the same time', async () => {
    await Promise.all([migrateFinance(pool), migrateFinance(pool)])
    const { rows } = await pool.query('SELECT version FROM finance.schema_migrations ORDER BY 1')
    expect(rows).toEqual([{ version: 1 }, { version: 2 }, { version: 3 }])
  })

  it('seed categories whose keywords do not overlap', async () => {
    const keywords = (await listCategories()).flatMap((entry) => entry.keywords)
    expect(keywords.length).toBeGreaterThan(100)
    expect(new Set(keywords).size).toBe(keywords.length)
    // Text of any transfer or payment, which says nothing about its purpose.
    for (const generic of ['โอนเงิน', 'transfer', 'payment', 'fee', 'ชำระเงิน']) {
      expect(keywords).not.toContain(generic)
    }
  })
})

describe('imports', () => {
  it('keep equal payments, and skip only what is already saved', async () => {
    const coffee = row('-20.00', { description: 'Coffee' })
    expect(await importRows([coffee])).toMatchObject({ added: 1, skipped: 0 })
    // The same day again, complete this time.
    expect(await importRows([coffee, coffee, row('-5.00')])).toMatchObject({ added: 2, skipped: 1 })
    expect(await importRows([coffee, coffee, row('-5.00')])).toMatchObject({ added: 0, skipped: 3 })
    expect(await list()).toMatchObject({ total: 3, sumOut: '45.00', sumIn: '0.00' })
    expect(await listAccounts()).toHaveLength(1)
  })

  it('are harmless when sent twice at once', async () => {
    const rows = [row('-1.00'), row('-2.00')]
    const results = await Promise.all([importRows(rows), importRows(rows), importRows(rows)])
    expect(results.map((result) => result.added).sort()).toEqual([0, 0, 2])
    expect(await listAccounts()).toMatchObject([{ transactions: 2 }])
  })

  it('that add nothing are not listed', async () => {
    const first = await importRows([row('-1.00')])
    expect(await importRows([row('-1.00')])).toEqual({
      importId: null,
      accountId: first.accountId,
      added: 0,
      skipped: 1,
    })
    expect(await listImports()).toMatchObject([{ id: first.importId, added: 1 }])
  })

  it.each([
    ['without digits', [null, null], [null, null]],
    ['with digits only in the statements', [null, null], ['7890', '7890']],
    ['with digits in the second statement only', [null, '7890'], [null, '7890']],
    ['with digits in the first statement only', ['7890', null], ['7890', null]],
  ])('one after another end in one new account, %s', async (_name, entered, stated) => {
    const results = []
    for (const [i, last4] of entered.entries()) {
      results.push(
        await saveImport(
          { newAccount: { ...newAccount, last4 } },
          `${i}.csv`,
          statement([row(`-${i + 1}.00`)], { accountLast4: stated[i] }),
          `hash ${i}`,
        ),
      )
    }
    expect(results).toMatchObject([{ added: 1 }, { added: 1 }])
    expect(await listAccounts()).toMatchObject([
      { id: results[0].accountId, last4: stated[0] ?? stated[1], transactions: 2 },
    ])
  })

  it('keep accounts with the same name but other digits apart', async () => {
    await importRows([row('-1.00')])
    const other = { newAccount: { ...newAccount, last4: null } }
    const stated = statement([row('-1.00')], { accountLast4: '1111' })
    await saveImport(other, 'x.pdf', stated, 'other')
    expect((await listAccounts()).map((account) => account.last4)).toEqual(['7890', '1111'])
  })

  it('save all rows or none', async () => {
    await expect(importRows([row('-1.00'), row('-2.00', { date: '2026-02-30' })])).rejects.toThrow()
    expect(await listAccounts()).toEqual([])
    expect(await listImports()).toEqual([])
    expect((await list()).total).toBe(0)
  })

  it('take the balance from the newest row, in the order of the statement', async () => {
    await importRows([
      row('-10.00', { date: '2026-11-02', balance: '90.00' }),
      row('-10.00', { date: '2026-11-02', balance: '80.00' }),
    ])
    await importRows([row('100.00', { date: '2026-11-01', balance: '100.00' })])
    expect(await listAccounts()).toMatchObject([{ balance: '80.00', balanceOn: '2026-11-02' }])
  })

  it('refuse a statement in another currency', async () => {
    const { id } = await done(saveAccountAction(null, newAccount))
    await expect(
      saveImport({ accountId: id }, 'x', statement([row('-1.00')], { currency: 'USD' }), 'hash'),
    ).rejects.toThrow('The statement is in USD, but the account is in THB.')
  })

  it('are deleted with their transactions, and can be repeated', async () => {
    const first = await importRows([row('-1.00')])
    await importRows([row('-1.00'), row('-2.00')])
    await done(deleteImportAction(first.importId!))
    expect((await list()).transactions.map((entry) => entry.amount)).toEqual(['-2.00'])
    expect(await importRows([row('-1.00'), row('-2.00')])).toMatchObject({ added: 1 })
    expect(await deleteImportAction(first.importId!)).toEqual({
      ok: false,
      error: 'This import no longer exists.',
    })
  })
})

describe('upload', () => {
  const parse = vi.fn(async () => statement([row('-1.00')]))
  const upload = async (fields: Record<string, string | File>, headers: HeadersInit = {}) => {
    const body = new FormData()
    for (const [name, value] of Object.entries(fields)) body.set(name, value)
    const response = await createStatementUpload(parse)(
      new Request('https://cms.test/-/finance/import/upload', {
        method: 'POST',
        body,
        headers: { origin: 'https://cms.test', ...headers },
      }),
    )
    return { status: response.status, body: await response.json() }
  }
  const file = new File(['data'], '1234567890.pdf')

  it('previews without saving, then saves', async () => {
    const preview = await upload({ file, password: 'secret' })
    expect(preview).toMatchObject({
      status: 200,
      body: { ok: true, data: { accountId: null, duplicates: 0 } },
    })
    expect(parse).toHaveBeenCalledWith({
      name: file.name,
      bytes: expect.any(Uint8Array),
      password: 'secret',
    })
    expect(await listAccounts()).toEqual([])

    const saved = await upload({ file, target: JSON.stringify({ newAccount }) })
    expect(saved.body).toMatchObject({ ok: true, data: { added: 1, skipped: 0 } })
    const [account] = await listAccounts()
    expect((await upload({ file })).body.data).toMatchObject({
      accountId: account.id,
      duplicates: 1,
    })
    expect(await listImports()).toMatchObject([{ fileName: 'x7890.pdf', added: 1 }])
  })

  it('tells when the same file was imported before, until that import is undone', async () => {
    expect((await upload({ file })).body.data.importedBefore).toBeNull()
    const target = JSON.stringify({ newAccount })
    // Twice at the same moment.
    const saved = await Promise.all([upload({ file, target }), upload({ file, target })])
    expect(saved.map(({ body }) => body.data.added).sort()).toEqual([0, 1])
    const [only, ...others] = await listImports()
    expect(others).toEqual([])

    // The name does not matter, the content does.
    const renamed = new File(['data'], 'other.pdf')
    expect((await upload({ file: renamed })).body.data.importedBefore).toEqual({
      importId: only.id,
      accountName: 'Main',
      createdAt: only.createdAt,
    })
    const changed = new File(['data2'], file.name)
    expect((await upload({ file: changed })).body.data).toMatchObject({
      importedBefore: null,
      duplicates: 1,
    })
    const { rows } = await pool.query('SELECT file_hash FROM finance.imports')
    const plain = createHash('sha256').update('data').digest()
    expect([plain.toString('hex'), plain.toString('base64url')]).not.toContain(rows[0].file_hash)

    await done(deleteImportAction(only.id))
    expect((await upload({ file })).body.data).toMatchObject({
      importedBefore: null,
      duplicates: 0,
    })
  })

  it('compares with the account that was picked', async () => {
    await upload({ file, target: JSON.stringify({ newAccount }) })
    const other = await done(saveAccountAction(null, { ...newAccount, name: 'B', last4: '1111' }))
    expect((await upload({ file, accountId: String(other.id) })).body.data).toMatchObject({
      accountId: other.id,
      duplicates: 0,
      importedBefore: { accountName: 'Main' },
    })
    await saveImport({ accountId: other.id }, 'x', statement([row('-1.00')]), 'x')
    expect((await upload({ file, accountId: String(other.id) })).body.data.duplicates).toBe(1)
    expect(await upload({ file, accountId: '999999' })).toMatchObject({
      status: 422,
      body: { error: 'This account no longer exists.' },
    })
    expect((await upload({ file, accountId: 'x' })).status).toBe(422)
  })

  it('needs the own origin and a session', async () => {
    expect((await upload({ file }, { origin: 'https://evil.test' })).status).toBe(403)
    clerk.userId = null
    expect(await upload({ file })).toMatchObject({ status: 401, body: { code: 'session' } })
    clerk.userId = 'user_other'
    expect((await upload({ file })).status).toBe(403)
  })

  it('answers expected problems with 4xx', async () => {
    parse.mockRejectedValueOnce(new StatementError('password', 'Enter the password.'))
    expect(await upload({ file })).toEqual({
      status: 422,
      body: { ok: false, error: 'Enter the password.', code: 'password' },
    })
    expect((await upload({ file: 'text' })).body.error).toBe('Choose a file.')
    expect((await upload({ file, target: '{' })).body.error).toBe('Choose an account.')
    expect((await upload({ file, target: '{"accountId":999999}' })).body.error).toBe(
      'This account no longer exists.',
    )
    const large = new File([new Uint8Array(15 * 1024 * 1024 + 1)], 'x.pdf')
    expect((await upload({ file: large })).status).toBe(413)
  })
})

describe('categories', () => {
  it('are found by keyword and never replace a chosen one', async () => {
    const [food, transport] = [await category('Food'), await category('Transport')]
    await importRows([
      row('-1.00', { description: 'GRABFOOD 1' }),
      row('-2.00', { description: 'Grab' }),
      row('-3.00', { description: 'โอนเงินให้ นาย ก' }),
    ])
    const ids = async () => (await list()).transactions.map((entry) => entry.categoryId).reverse()
    expect(await ids()).toEqual([food.id, transport.id, null])

    const [unknown, trip] = (await list()).transactions
    await done(updateTransactionAction(trip.id, { categoryId: food.id }))
    const gifts = await done(
      saveCategoryAction(null, { name: 'Gifts', kind: 'expense', keywords: ['นาย ก', 'grab'] }),
    )
    expect(await done(applyKeywordsAction())).toBe(1)
    expect(await ids()).toEqual([food.id, food.id, gifts.id])
    expect(await category('Gifts')).toMatchObject({ transactions: 1 })

    await done(deleteCategoryAction(gifts.id))
    expect(await getTransactions([unknown.id, 999_999])).toMatchObject([
      { id: unknown.id, categoryId: null },
    ])
    expect(await saveCategoryAction(null, { name: 'food', kind: 'income', keywords: [] })).toEqual({
      ok: false,
      error: 'There is already a category with this name.',
    })
  })
})

describe('transactions', () => {
  it('can be added, noted, searched and deleted by hand', async () => {
    const account = await done(saveAccountAction(null, newAccount))
    const tea = await done(
      addTransactionAction(manual({ accountId: account.id, description: 'Starbucks 100%' })),
    )
    expect(tea).toMatchObject({
      accountName: 'Main',
      date: '2026-11-05',
      amount: '-100.00',
      categoryName: 'Food',
      source: 'manual',
      purchases: [],
    })
    await done(addTransactionAction(manual({ amount: '5', date: '2026-10-31' })))
    expect(await done(updateTransactionAction(tea.id, { note: 'with Ann' }))).toMatchObject({
      note: 'with Ann',
      categoryName: 'Food',
    })
    const found = async (query: object) => (await list(query)).total
    expect(await found({ q: '100% ann' })).toBe(1)
    expect(await found({ q: '%' })).toBe(1)
    expect(await found({ month: '2026-10' })).toBe(1)
    expect(await found({ direction: 'in' })).toBe(1)
    expect(await found({ category: 'none' })).toBe(1)
    expect(await found({ account: String(account.id) })).toBe(1)
    expect(await list({ limit: '1', page: '9' })).toMatchObject({
      total: 2,
      page: 2,
      totalPages: 2,
      sumIn: '5.00',
      sumOut: '100.00',
    })
    await done(deleteTransactionAction(tea.id))
    expect(await deleteTransactionAction(tea.id)).toMatchObject({ ok: false })
  })

  it('from a statement stay until their import is deleted', async () => {
    await importRows([row('-1.00')])
    const [{ id }] = (await list()).transactions
    expect(await deleteTransactionAction(id)).toEqual({
      ok: false,
      error: 'This transaction comes from a statement. Delete the import to remove it.',
    })
  })

  it('sum up another currency only when there is nothing else', async () => {
    await done(addTransactionAction(manual({ currency: 'JPY' })))
    expect((await list()).sumOut).toBe('100.00')
    await done(addTransactionAction(manual({ amount: '-7' })))
    expect((await list()).sumOut).toBe('7.00')
  })

  it('keep the currency of their account', async () => {
    const { id } = await done(saveAccountAction(null, newAccount))
    expect(await addTransactionAction(manual({ accountId: id, currency: 'USD' }))).toEqual({
      ok: false,
      error: 'This account is in THB.',
    })
    await done(addTransactionAction(manual({ accountId: id })))
    expect(await saveAccountAction(id, { ...newAccount, currency: 'USD' })).toMatchObject({
      ok: false,
    })
    await done(deleteAccountAction(id))
    expect((await list()).total).toBe(0)
  })

  it('reject strangers and unknown ids', async () => {
    expect(await addTransactionAction(manual({ categoryId: 999_999 }))).toEqual({
      ok: false,
      error: 'The account or category no longer exists.',
    })
    clerk.userId = null
    expect(await addTransactionAction(manual())).toEqual({
      ok: false,
      error: 'Your session has ended. Sign in again.',
    })
  })
})

describe('purchases', () => {
  it('are pulled by themselves and follow their app', async () => {
    apps.books = [book(1), book(2)]
    apps.items = [book(1, { kind: 'item', title: 'Keychain' })]
    expect(await getPurchases()).toMatchObject({
      purchases: { length: 3 },
      waiting: [],
      withoutPrice: { books: 2, items: 1 },
    })
    apps.books = [book(1, { title: 'New title', amount: '150.00', boughtOn: '2026-11-06' })]
    expect((await getPurchases()).purchases).toMatchObject([
      { kind: 'book', refId: 1, title: 'New title', amount: '150.00', boughtOn: '2026-11-06' },
      { kind: 'item', refId: 1, title: 'Keychain' },
    ])
  })

  it('wait for a click when automatic pulling is off', async () => {
    await done(saveSettingsAction({ autoPull: false }))
    apps.books = [book(1), book(2), book(3)]
    expect(await getPurchases()).toMatchObject({ purchases: [], waiting: { length: 3 } })
    expect((await getOverview('2026-11')).spending).toBe('0.00')
    expect(await done(pullPurchasesAction([{ kind: 'book', refId: 2 }]))).toBe(1)
    expect((await getPurchases()).waiting.map((source) => source.refId)).toEqual([1, 3])
    expect(await done(pullPurchasesAction())).toBe(2)
    expect(await done(pullPurchasesAction())).toBe(0)
  })

  it('stay away once removed, until pulled by hand', async () => {
    apps.books = [book(1), book(2)]
    for (const { id } of (await getPurchases()).purchases) await done(removePurchaseAction(id))
    apps.books = [book(1, { title: 'New title' })]
    const away = { purchases: [], waiting: [], removed: [book(1, { title: 'New title' })] }
    expect(await getPurchases()).toMatchObject(away)
    expect(await done(pullPurchasesAction())).toBe(0)
    expect(await getPurchases()).toMatchObject(away)
    expect((await getOverview('2026-11')).spending).toBe('0.00')

    expect(await done(pullPurchasesAction([{ kind: 'book', refId: 1 }]))).toBe(1)
    expect(await done(pullPurchasesAction([{ kind: 'book', refId: 1 }]))).toBe(0)
    expect(await getPurchases()).toMatchObject({
      purchases: [{ refId: 1, title: 'New title' }],
      waiting: [],
      removed: [],
    })
  })

  it('stay as they are when an app fails', async () => {
    apps.books = [book(1)]
    await getPurchases()
    apps.broken = true
    const log = vi.spyOn(process.stderr, 'write').mockReturnValue(true)
    expect(await getPurchases()).toMatchObject({ purchases: { length: 1 }, waiting: [] })
    expect((await getOverview('2026-11')).spending).toBe('100.00')
    expect(log).toHaveBeenCalledTimes(2)
    log.mockRestore()
  })

  it('can be pulled from several tabs at once', async () => {
    apps.books = [book(1), book(2)]
    await Promise.all(Array.from({ length: 6 }, () => getPurchases()))
    expect((await getPurchases()).purchases).toHaveLength(2)
  })

  it('count once, matched or not', async () => {
    apps.books = [book(1), book(2, { amount: '50.25' })]
    const payment = await done(addTransactionAction(manual({ amount: '-150.25' })))
    const spending = async () => (await getOverview('2026-11')).spending
    expect(await spending()).toBe('300.50')

    const { purchases, suggestions } = await getPurchases()
    expect(suggestions.map((entry) => entry.transaction.id)).toEqual([payment.id, payment.id])
    for (const { id } of purchases) await done(matchPurchaseAction(id, payment.id))
    expect(await spending()).toBe('150.25')
    expect((await getPurchases()).suggestions).toEqual([])
    expect((await getTransactions([payment.id]))[0].purchases).toHaveLength(2)
    // Bought in the month, whoever paid for it.
    expect((await getOverview('2026-11')).purchases).toEqual({ books: '150.25', items: '0.00' })

    await done(deleteTransactionAction(payment.id))
    expect((await getPurchases()).purchases.map((entry) => entry.transactionId)).toEqual([
      null,
      null,
    ])
    expect(await spending()).toBe('150.25')
  })

  it('are only matched with payments that exist', async () => {
    apps.books = [book(1)]
    const [{ id }] = (await getPurchases()).purchases
    const received = await done(addTransactionAction(manual({ amount: '100' })))
    expect(await matchPurchaseAction(id, received.id)).toMatchObject({ ok: false })
    expect(await matchPurchaseAction(id, 999_999)).toMatchObject({ ok: false })
    expect(await matchPurchaseAction(999_999, null)).toMatchObject({ ok: false })
  })

  it('become unmatched when the import of their payment is deleted', async () => {
    apps.books = [book(1)]
    const { importId } = await importRows([row('-100.00', { date: '2026-11-06' })])
    const { purchases, suggestions } = await getPurchases()
    await done(matchPurchaseAction(purchases[0].id, suggestions[0].transaction.id))
    await done(deleteImportAction(importId!))
    expect((await getPurchases()).purchases[0].transactionId).toBeNull()
  })
})

describe('overview', () => {
  it('sums up a month', async () => {
    const id = async (name: string) => (await category(name)).id
    const add = async (
      amount: string,
      name: string | null,
      patch: Partial<TransactionInput> = {},
    ) =>
      done(
        addTransactionAction(
          manual({ amount, categoryId: name === null ? null : await id(name), ...patch }),
        ),
      )
    await add('1000.10', 'Salary')
    await add('0.20', null)
    await add('-300.30', 'Food')
    await add('50.10', 'Food') // refund
    await add('-20.00', null)
    await add('-500.00', 'Transfer')
    await add('500.00', 'Transfer')
    await add('-9.99', 'Food', { currency: 'USD' })
    await add('-1.00', 'Food', { date: '2026-10-31' })
    await add('-1.00', 'Food', { date: '2026-12-01' })
    apps.books = [book(1, { amount: '40.00', boughtOn: '2026-11-30' })]
    apps.items = [book(1, { kind: 'item', amount: '900.00', currency: 'JPY' })]

    const overview = await getOverview('2026-11')
    expect(overview).toMatchObject({
      month: '2026-11',
      income: '1000.30',
      spending: '310.20',
      net: '690.10',
      balance: null,
      byCategory: [
        { name: 'Food', amount: '250.20' },
        { name: 'Books & hobby', amount: '40.00' },
        { categoryId: null, name: 'No category', amount: '20.00' },
      ],
      purchases: { books: '40.00', items: '0.00' },
      otherCurrencies: [
        { currency: 'JPY', amount: '900.00' },
        { currency: 'USD', amount: '9.99' },
      ],
      // Every month together: October's and December's food too.
      allTime: { income: '1000.30', spending: '312.20', net: '688.10', since: '2026-10-31' },
    })
    expect(overview.months).toHaveLength(12)
    expect(overview.months.find(({ month }) => month === '2026-11')).toEqual({
      month: '2026-11',
      income: '1000.30',
      spending: '310.20',
    })
  })

  it('starts at the current month and covers 12 months without gaps', async () => {
    const { month, months, income, spending } = await getOverview('nonsense')
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' })
    expect(month).toBe(today.slice(0, 7))
    expect([income, spending]).toEqual(['0.00', '0.00'])
    expect(months.at(-1)).toEqual({ month, income: '0.00', spending: '0.00' })
    const old = await getOverview('2020-02')
    expect(old.months.map((entry) => entry.month)).toEqual([
      ...Array.from({ length: 10 }, (_, i) => `2019-${String(i + 3).padStart(2, '0')}`),
      '2020-01',
      '2020-02',
    ])
  })
})
