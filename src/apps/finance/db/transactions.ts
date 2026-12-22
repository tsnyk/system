import type { Pool, PoolClient } from 'pg'

import { FinanceError } from '../errors'
import type { Transaction, TransactionInput, TransactionList, TransactionQuery } from '../types'
import { loadCategorizer } from './categories'
import { getFinancePool, inTransaction } from './pool'

// Dates as text: pg would turn a date into a Date in the server's time zone.
const SELECT = `
  SELECT t.id, t.account_id AS "accountId", a.name AS "accountName",
    to_char(t.date, 'YYYY-MM-DD') AS date, left(t.time::text, 5) AS time, t.amount, t.currency,
    t.balance, t.type, t.description, t.channel, t.category_id AS "categoryId",
    c.name AS "categoryName", c.kind AS "categoryKind", t.note,
    CASE WHEN t.import_id IS NULL THEN 'manual' ELSE 'statement' END AS source,
    coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', id, 'title', title) ORDER BY id)
      FROM finance.purchases WHERE transaction_id = t.id
    ), '[]') AS purchases
  FROM finance.transactions t
  LEFT JOIN finance.accounts a ON a.id = t.account_id
  LEFT JOIN finance.categories c ON c.id = t.category_id`

const NEWEST_FIRST = 'ORDER BY t.date DESC, t.time DESC NULLS LAST, t.id DESC'
/** The amount too, so "1250" finds a payment. */
const HAYSTACK = `concat_ws(' ', t.type, t.description, t.channel, t.note, t.amount::text)`

const escapeLike = (term: string) => term.replace(/[\\%_]/g, (char) => `\\${char}`)

export async function getTransactions(
  ids: number[],
  db?: Pool | PoolClient,
): Promise<Transaction[]> {
  if (ids.length === 0) return []
  const { rows } = await (db ?? (await getFinancePool())).query<Transaction>(
    `${SELECT} WHERE t.id = ANY($1::int[]) ${NEWEST_FIRST}`,
    [ids],
  )
  return rows
}

export async function listTransactions(query: TransactionQuery): Promise<TransactionList> {
  const { q, limit } = query
  const pool = await getFinancePool()
  const params: unknown[] = []
  const conditions: string[] = []
  const where = (condition: (param: string) => string, value: unknown) => {
    params.push(value)
    conditions.push(condition(`$${params.length}`))
  }
  for (const term of q.normalize('NFC').split(/\s+/).filter(Boolean).slice(0, 10)) {
    where((param) => `${HAYSTACK} ILIKE ${param}`, `%${escapeLike(term)}%`)
  }
  if (query.account !== undefined) where((param) => `t.account_id = ${param}`, query.account)
  if (query.category === 'none') conditions.push('t.category_id IS NULL')
  else if (query.category !== undefined) {
    where((param) => `t.category_id = ${param}`, query.category)
  }
  if (query.direction) conditions.push(`t.amount ${query.direction === 'in' ? '>' : '<'} 0`)
  if (query.month) {
    where(
      (param) => `t.date >= ${param}::date AND t.date < ${param}::date + interval '1 month'`,
      `${query.month}-01`,
    )
  }
  const filter = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''

  const { rows: counted } = await pool.query<{ total: number; sumIn: string; sumOut: string }>(
    `WITH found AS (SELECT amount, currency FROM finance.transactions t ${filter}),
     shown AS (
       SELECT CASE WHEN count(DISTINCT currency) = 1 THEN min(currency) ELSE 'THB' END AS currency
       FROM found
     )
     SELECT count(*)::int AS total,
       coalesce(sum(amount) FILTER (WHERE amount > 0 AND currency = (TABLE shown)), 0.00) AS "sumIn",
       coalesce(-sum(amount) FILTER (WHERE amount < 0 AND currency = (TABLE shown)), 0.00) AS "sumOut"
     FROM found`,
    params,
  )
  const { total, sumIn, sumOut } = counted[0]
  const totalPages = Math.max(1, Math.ceil(total / limit))
  const page = Math.min(Math.max(1, query.page), totalPages)
  const { rows: transactions } = await pool.query<Transaction>(
    `${SELECT} ${filter} ${NEWEST_FIRST} LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, limit, (page - 1) * limit],
  )
  return { transactions, total, sumIn, sumOut, page, limit, totalPages }
}

/** Without a category, the keywords decide. */
export async function addTransaction(input: TransactionInput): Promise<Transaction> {
  return inTransaction(async (client) => {
    if (input.accountId !== null) {
      const { rows } = await client.query<{ currency: string }>(
        'SELECT currency FROM finance.accounts WHERE id = $1 FOR SHARE',
        [input.accountId],
      )
      if (!rows[0]) throw new FinanceError('This account no longer exists.')
      if (rows[0].currency !== input.currency) {
        throw new FinanceError(`This account is in ${rows[0].currency}.`)
      }
    }
    const categoryId =
      input.categoryId ?? (await loadCategorizer(client))({ ...input, type: null, channel: null })
    const { rows } = await client.query<{ id: number }>(
      `INSERT INTO finance.transactions
         (account_id, date, amount, currency, description, category_id, note)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [
        input.accountId,
        input.date,
        input.amount,
        input.currency,
        input.description,
        categoryId,
        input.note,
      ],
    )
    return (await getTransactions([rows[0].id], client))[0]
  })
}

export async function updateTransaction(
  id: number,
  patch: { categoryId?: number | null; note?: string | null },
): Promise<Transaction | null> {
  const pool = await getFinancePool()
  await pool.query(
    `UPDATE finance.transactions SET
       category_id = CASE WHEN $2 THEN $3::int ELSE category_id END,
       note = CASE WHEN $4 THEN $5 ELSE note END
     WHERE id = $1`,
    [
      id,
      patch.categoryId !== undefined,
      patch.categoryId ?? null,
      patch.note !== undefined,
      patch.note ?? null,
    ],
  )
  return (await getTransactions([id]))[0] ?? null
}

/** Only one entered by hand; its purchases count as spending themselves again. */
export async function deleteTransaction(id: number): Promise<boolean> {
  const pool = await getFinancePool()
  const { rowCount } = await pool.query(
    'DELETE FROM finance.transactions WHERE id = $1 AND import_id IS NULL',
    [id],
  )
  if (rowCount) return true
  if ((await getTransactions([id])).length === 0) return false
  throw new FinanceError('This transaction comes from a statement. Delete the import to remove it.')
}
