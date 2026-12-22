import type { Pool, PoolClient } from 'pg'

import { FinanceError } from '../errors'
import type { Account, AccountInput } from '../types'
import { getFinancePool } from './pool'

/** Ids follow the order of the statement, so within a day the highest one is the newest. */
async function select(db: Pool | PoolClient, id: number | null): Promise<Account[]> {
  const { rows } = await db.query<Account>(
    `SELECT a.id, a.name, a.bank, a.last4, a.currency, newest.balance, newest.day AS "balanceOn",
       (SELECT count(*)::int FROM finance.transactions WHERE account_id = a.id) AS transactions
     FROM finance.accounts a
     LEFT JOIN LATERAL (
       SELECT balance, to_char(date, 'YYYY-MM-DD') AS day FROM finance.transactions
       WHERE account_id = a.id AND balance IS NOT NULL ORDER BY date DESC, id DESC LIMIT 1
     ) newest ON true
     WHERE $1::int IS NULL OR a.id = $1
     ORDER BY a.name COLLATE "und-x-icu", a.id`,
    [id],
  )
  return rows
}

export async function listAccounts(): Promise<Account[]> {
  return select(await getFinancePool(), null)
}

export async function insertAccount(
  db: Pool | PoolClient,
  { name, bank, last4, currency }: AccountInput,
): Promise<number> {
  const { rows } = await db.query<{ id: number }>(
    `INSERT INTO finance.accounts (name, bank, last4, currency) VALUES ($1, $2, $3, $4)
     RETURNING id`,
    [name, bank, last4, currency],
  )
  return rows[0].id
}

export async function saveAccount(id: number | null, input: AccountInput): Promise<Account | null> {
  const pool = await getFinancePool()
  if (id === null) return (await select(pool, await insertAccount(pool, input)))[0]

  const { rowCount } = await pool.query(
    `UPDATE finance.accounts a SET name = $2, bank = $3, last4 = $4, currency = $5
     WHERE id = $1 AND (currency = $5
       OR NOT EXISTS (SELECT FROM finance.transactions WHERE account_id = a.id))`,
    [id, input.name, input.bank, input.last4, input.currency],
  )
  const [account] = await select(pool, id)
  if (account && !rowCount) {
    throw new FinanceError('The currency cannot change while the account has transactions.')
  }
  return account ?? null
}

/** With its imports and transactions. */
export async function deleteAccount(id: number): Promise<boolean> {
  const pool = await getFinancePool()
  const { rowCount } = await pool.query('DELETE FROM finance.accounts WHERE id = $1', [id])
  return rowCount === 1
}
