import type { PoolClient } from 'pg'

import { FinanceError } from '../errors'
import type { FinanceSettings, Purchase } from '../types'
import { getFinancePool, inTransaction } from './pool'

export async function listPurchases(): Promise<Purchase[]> {
  const pool = await getFinancePool()
  const { rows } = await pool.query<Purchase>(
    `SELECT id, kind, ref_id AS "refId", title, amount, currency,
       to_char(bought_on, 'YYYY-MM-DD') AS "boughtOn", transaction_id AS "transactionId"
     FROM finance.purchases WHERE NOT removed ORDER BY bought_on DESC, id DESC`,
  )
  return rows
}

/** Payments near an unmatched purchase that do not cover another one yet. */
export async function candidatePayments(): Promise<
  { id: number; date: string; amount: string; currency: string }[]
> {
  const pool = await getFinancePool()
  const { rows } = await pool.query(
    `SELECT t.id, to_char(t.date, 'YYYY-MM-DD') AS date, t.amount, t.currency
     FROM finance.transactions t LEFT JOIN finance.categories c ON c.id = t.category_id
     WHERE t.amount < 0 AND c.kind IS DISTINCT FROM 'transfer'
       AND NOT EXISTS (SELECT FROM finance.purchases WHERE transaction_id = t.id)
       AND EXISTS (
         SELECT FROM finance.purchases p
         WHERE p.transaction_id IS NULL AND NOT p.removed AND p.currency = t.currency
           AND t.date BETWEEN p.bought_on - 3 AND p.bought_on + 7
       )
     ORDER BY t.date, t.id`,
  )
  return rows
}

/** Remembered, so the book or item is not pulled again by itself. */
export async function removePurchase(id: number): Promise<boolean> {
  const pool = await getFinancePool()
  const { rowCount } = await pool.query(
    `UPDATE finance.purchases SET removed = true, transaction_id = NULL
     WHERE id = $1 AND NOT removed`,
    [id],
  )
  return rowCount === 1
}

/** The currency may differ: a card pays for a purchase in yen with baht. */
export async function matchPurchase(id: number, transactionId: number | null): Promise<boolean> {
  return inTransaction(async (client) => {
    if (transactionId !== null) {
      const { rows } = await client.query<{ outgoing: boolean }>(
        'SELECT amount < 0 AS outgoing FROM finance.transactions WHERE id = $1 FOR KEY SHARE',
        [transactionId],
      )
      if (!rows[0]) throw new FinanceError('This transaction no longer exists.')
      if (!rows[0].outgoing) throw new FinanceError('Choose a payment, not money you received.')
    }
    const { rowCount } = await client.query(
      'UPDATE finance.purchases SET transaction_id = $2 WHERE id = $1 AND NOT removed',
      [id, transactionId],
    )
    return rowCount === 1
  })
}

export async function getSettings(client?: PoolClient): Promise<FinanceSettings> {
  const { rows } = await (client ?? (await getFinancePool())).query<FinanceSettings>(
    'SELECT auto_pull AS "autoPull" FROM finance.settings',
  )
  return { autoPull: rows[0]?.autoPull ?? true }
}

export async function saveSettings({ autoPull }: FinanceSettings): Promise<void> {
  const pool = await getFinancePool()
  await pool.query(
    `INSERT INTO finance.settings (auto_pull) VALUES ($1)
     ON CONFLICT (id) DO UPDATE SET auto_pull = excluded.auto_pull`,
    [autoPull],
  )
}
