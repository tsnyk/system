import type { PoolClient } from 'pg'

import { FinanceError } from '../errors'
import { MAX_SLIPS } from '../schema'
import { pickPayment, type Moment } from '../slips/match'
import { receiverKey } from '../slips/parse'
import type { Money, Receiver, Slip, SlipData, SlipInput, SlipOverview, SlipPage } from '../types'
import { loadCategorizer } from './categories'
import { getFinancePool, inTransaction } from './pool'

export const SLIPS_PER_PAGE = 50

/**
 * Waits for the user. A slip whose transaction was deleted waits again: undoing an import must not
 * lose the payment.
 */
const OPEN = `(s.state = 'open' OR (s.state = 'linked' AND s.transaction_id IS NULL))`
const READY = 's.amount IS NOT NULL AND s.date IS NOT NULL'

const SELECT = `
  SELECT s.id, s.file_name AS "fileName", s.asset_id AS "assetId", s.bank, s.amount,
    to_char(s.date, 'YYYY-MM-DD') AS date, left(s.time::text, 5) AS time, s.reference, s.payee,
    s.incoming
  FROM finance.slips s`

export async function getSlips(page: number): Promise<Omit<SlipOverview, 'problem'>> {
  const pool = await getFinancePool()
  const { rows } = await pool.query<
    Pick<SlipOverview, 'waiting' | 'ready' | 'incomplete' | 'linked'>
  >(
    `SELECT count(*) FILTER (WHERE state = 'waiting')::int AS waiting,
       count(*) FILTER (WHERE ${OPEN} AND ${READY})::int AS ready,
       count(*) FILTER (WHERE ${OPEN} AND NOT (${READY}))::int AS incomplete,
       count(*) FILTER (WHERE state = 'linked' AND transaction_id IS NOT NULL)::int AS linked
     FROM finance.slips s`,
  )
  const [counts] = rows
  const totalPages = Math.max(1, Math.ceil((counts.ready + counts.incomplete) / SLIPS_PER_PAGE))
  const shown = Math.min(Math.max(1, page), totalPages)
  // Those that need the user come first.
  const { rows: slips } = await pool.query<Slip>(
    `${SELECT} WHERE ${OPEN}
     ORDER BY (${READY}), s.date DESC NULLS LAST, s.time DESC NULLS LAST, s.id DESC
     LIMIT $1 OFFSET $2`,
    [SLIPS_PER_PAGE, (shown - 1) * SLIPS_PER_PAGE],
  )
  return { ...counts, slips, page: shown, totalPages }
}

export async function countWaiting(): Promise<number> {
  const { rows } = await (
    await getFinancePool()
  ).query<{ count: number }>(
    `SELECT count(*)::int AS count FROM finance.slips WHERE state = 'waiting'`,
  )
  return rows[0].count
}

export async function isKnownSlip(key: string): Promise<boolean> {
  const pool = await getFinancePool()
  return Boolean((await pool.query('SELECT FROM finance.slips WHERE key = $1', [key])).rowCount)
}

/** False: this picture was given before. */
export async function queueUpload(key: string, fileName: string, file: string): Promise<boolean> {
  if ((await countWaiting()) >= MAX_SLIPS) {
    throw new FinanceError(
      `${MAX_SLIPS.toLocaleString('en')} slips are already waiting. Add more when they are read.`,
    )
  }
  const { rowCount } = await (
    await getFinancePool()
  ).query(
    `INSERT INTO finance.slips (key, file_name, file) VALUES ($1, $2, $3)
     ON CONFLICT (key) DO NOTHING`,
    [key, fileName, file],
  )
  return Boolean(rowCount)
}

/** Answers how many are new; photos looked at before are left out. */
export async function queueAssets(
  assets: { key: string; id: string; fileName: string }[],
): Promise<number> {
  const { rowCount } = await (
    await getFinancePool()
  ).query(
    `INSERT INTO finance.slips (key, asset_id, file_name)
     SELECT a.key, a.id, a."fileName"
     FROM jsonb_to_recordset($1::jsonb) AS a (key text, id uuid, "fileName" text)
     ON CONFLICT (key) DO NOTHING`,
    [JSON.stringify(assets)],
  )
  return rowCount ?? 0
}

export interface WaitingSlip {
  id: number
  assetId: string | null
  /** in SLIPS_DIR */
  file: string | null
}

export async function nextWaiting(): Promise<WaitingSlip | null> {
  const { rows } = await (
    await getFinancePool()
  ).query<WaitingSlip>(
    `SELECT id, asset_id AS "assetId", file FROM finance.slips
     WHERE state = 'waiting' ORDER BY id LIMIT 1`,
  )
  return rows[0] ?? null
}

/** The picture of an upload, or which photo in Immich it is. */
export async function getSlipImage(id: number): Promise<Omit<WaitingSlip, 'id'> | null> {
  const { rows } = await (
    await getFinancePool()
  ).query<Omit<WaitingSlip, 'id'>>(
    'SELECT asset_id AS "assetId", file FROM finance.slips WHERE id = $1',
    [id],
  )
  return rows[0] ?? null
}

/** Payments of this amount around this day that no other slip belongs to. */
async function paymentsFor(client: PoolClient, slip: { amount: string; date: string }) {
  const { rows } = await client.query<Moment & { id: number; incoming: boolean }>(
    `SELECT t.id, to_char(t.date, 'YYYY-MM-DD') AS date, left(t.time::text, 5) AS time, a.bank,
       t.amount > 0 AS incoming
     FROM finance.transactions t LEFT JOIN finance.accounts a ON a.id = t.account_id
     WHERE abs(t.amount) = $1 AND t.currency = 'THB' AND t.date BETWEEN $2::date - 1 AND $2::date + 1
       AND NOT EXISTS (SELECT FROM finance.slips WHERE transaction_id = t.id)`,
    [slip.amount, slip.date],
  )
  return rows
}

/**
 * `data` null: it is not a slip. An upload is kept for the user even then. A slip that is read again
 * keeps its transaction and what the user has entered.
 */
export async function finishReading(id: number, data: SlipData | null): Promise<void> {
  await inTransaction(async (client) => {
    const { rows: found } = await client.query<
      SlipData & { transactionId: number | null; incoming: boolean; payeeKey: string | null }
    >(
      `SELECT bank, amount, to_char(date, 'YYYY-MM-DD') AS date, left(time::text, 5) AS time,
         reference, payee, transaction_id AS "transactionId", incoming, payee_key AS "payeeKey"
       FROM finance.slips WHERE id = $1 AND state = 'waiting' FOR UPDATE`,
      [id],
    )
    const known = found[0]
    if (!known) return
    if (!data) {
      await client.query(
        `UPDATE finance.slips SET state = CASE
           WHEN transaction_id IS NOT NULL THEN 'linked'
           WHEN asset_id IS NULL OR num_nonnulls(amount, date, payee) > 0 THEN 'open'
           ELSE 'other' END
         WHERE id = $1`,
        [id],
      )
      return
    }
    const bank = data.bank ?? known.bank
    const reference = data.reference ?? known.reference
    // The user can only save a slip that is complete, so what is known of others was read badly.
    const isSettled = Boolean(known.transactionId || (known.amount && known.date && known.payee))
    const [best, spare] = isSettled ? [known, data] : [data, known]
    const amount = best.amount ?? spare.amount
    const date = best.date ?? spare.date
    const time =
      (date === best.date ? best.time : null) ?? (date === spare.date ? spare.time : null)
    // A receiver can be renamed even so.
    const isRenamed = known.payee !== null && receiverKey(known.payee) !== known.payeeKey
    const payeeKey = data.payee ? receiverKey(data.payee) : known.payeeKey
    const { rows: earlier } = await client.query<{ payee: string }>(
      `SELECT payee FROM finance.slips WHERE payee_key = $1 AND payee IS NOT NULL
       ORDER BY id DESC LIMIT 1`,
      [payeeKey],
    )
    const payee =
      isSettled || isRenamed
        ? (known.payee ?? earlier[0]?.payee ?? data.payee)
        : (earlier[0]?.payee ?? data.payee ?? known.payee)
    // The same transfer in another picture. Without two references: same amount in the same minute.
    const { rowCount: twins } = await client.query(
      `SELECT FROM finance.slips
       WHERE id <> $1 AND state IN ('open', 'linked', 'ignored') AND amount = $2 AND date = $3
         AND CASE WHEN reference IS NOT NULL AND $5::text IS NOT NULL
               THEN lower(reference) = lower($5) ELSE time = $4::time END
       LIMIT 1`,
      [id, amount, date, time, reference],
    )
    const isTwin = Boolean(twins) && known.transactionId === null
    const payment =
      !isTwin && known.transactionId === null && amount && date
        ? pickPayment({ date, time, bank }, await paymentsFor(client, { amount, date }))
        : null
    const transactionId = known.transactionId ?? payment?.id ?? null
    const state = isTwin ? 'duplicate' : transactionId !== null ? 'linked' : 'open'
    await client.query(
      `UPDATE finance.slips SET state = $2, bank = $3, amount = $4, date = $5, time = $6,
         reference = $7, payee = $8, transaction_id = $9, incoming = $10, payee_key = $11
       WHERE id = $1 AND state = 'waiting'`,
      [
        id,
        state,
        bank,
        amount,
        date,
        time,
        reference,
        payee,
        transactionId,
        payment?.incoming ?? known.incoming,
        payeeKey,
      ],
    )
  })
}

export async function updateSlip(id: number, input: SlipInput): Promise<boolean> {
  const { rowCount } = await (
    await getFinancePool()
  ).query(
    // Another day: the time that was read is not to be trusted either.
    `UPDATE finance.slips s SET amount = $2, time = CASE WHEN date = $3 THEN time END, date = $3,
       payee = $4, incoming = $5
     WHERE id = $1 AND ${OPEN}`,
    [id, input.amount, input.date, input.payee, input.incoming],
  )
  return Boolean(rowCount)
}

export async function ignoreSlip(id: number): Promise<boolean> {
  const { rowCount } = await (
    await getFinancePool()
  ).query(`UPDATE finance.slips s SET state = 'ignored' WHERE id = $1 AND ${OPEN}`, [id])
  return Boolean(rowCount)
}

/** Without `id`: all that are ready. A payment that is there by now is used instead of added. */
export async function addSlips(
  id: number | null,
  describe: (slip: Slip) => string,
): Promise<{ added: number; linked: number }> {
  return inTransaction(async (client) => {
    const { rows } = await client.query<Slip & { amount: string; date: string }>(
      `${SELECT} WHERE ${OPEN} AND ${READY} AND ($1::int IS NULL OR s.id = $1)
       ORDER BY s.date, s.time, s.id LIMIT ${MAX_SLIPS} FOR UPDATE`,
      [id],
    )
    const categoryOf = await loadCategorizer(client)
    // Only when there is no doubt which account of the bank it was.
    const { rows: accounts } = await client.query<{ bank: string; id: number }>(
      `SELECT bank, min(id) AS id FROM finance.accounts WHERE currency = 'THB' AND bank <> 'other'
       GROUP BY bank HAVING count(*) = 1`,
    )
    let added = 0
    for (const slip of rows) {
      const { amount, date, time, bank, incoming } = slip
      const existing = pickPayment({ date, time, bank }, await paymentsFor(client, slip))
      let transactionId = existing?.id
      if (transactionId === undefined) {
        const description = describe(slip)
        const signed = incoming ? amount : `-${amount}`
        const inserted = await client.query<{ id: number }>(
          `INSERT INTO finance.transactions
             (account_id, date, time, amount, currency, description, category_id)
           VALUES ($1, $2, $3, $4, 'THB', $5, $6) RETURNING id`,
          [
            // Who receives money sees the bank of the sender on the slip.
            incoming ? null : (accounts.find((account) => account.bank === bank)?.id ?? null),
            date,
            time,
            signed,
            description,
            categoryOf({ amount: signed, description, type: null, channel: null }),
          ],
        )
        transactionId = inserted.rows[0].id
        added++
      }
      await client.query(
        `UPDATE finance.slips SET state = 'linked', transaction_id = $2, created_transaction = $3
         WHERE id = $1`,
        [slip.id, transactionId, !existing],
      )
    }
    return { added, linked: rows.length - added }
  })
}

/**
 * A statement that is imported after its slips states the same payments: its rows take the place of
 * the transactions made from slips, with their category, note and purchases.
 */
export async function replaceSlipPayments(client: PoolClient, importId: number): Promise<void> {
  const { rows: made } = await client.query<Moment & { id: number; amount: string }>(
    `SELECT t.id, t.amount, to_char(t.date, 'YYYY-MM-DD') AS date, left(t.time::text, 5) AS time, s.bank
     FROM finance.transactions t JOIN finance.slips s ON s.transaction_id = t.id
     JOIN finance.imports i ON i.id = $1
     WHERE s.created_transaction AND t.import_id IS NULL
       AND (t.account_id IS NULL OR t.account_id = i.account_id)
       AND t.currency = 'THB' AND t.date BETWEEN i.from_date - 1 AND i.to_date + 1
     ORDER BY t.date, t.time, t.id`,
    [importId],
  )
  for (const old of made) {
    const { rows } = await client.query<Moment & { id: number }>(
      `SELECT t.id, to_char(t.date, 'YYYY-MM-DD') AS date, left(t.time::text, 5) AS time, a.bank
       FROM finance.transactions t JOIN finance.accounts a ON a.id = t.account_id
       WHERE t.import_id = $1 AND t.amount = $2 AND t.currency = 'THB'
         AND t.date BETWEEN $3::date - 1 AND $3::date + 1
         AND NOT EXISTS (SELECT FROM finance.slips WHERE transaction_id = t.id)`,
      [importId, old.amount, old.date],
    )
    const row = pickPayment(old, rows)
    if (!row) continue
    await client.query(
      `UPDATE finance.transactions new
       SET category_id = coalesce(old.category_id, new.category_id), note = old.note
       FROM finance.transactions old WHERE new.id = $1 AND old.id = $2`,
      [row.id, old.id],
    )
    await client.query(
      'UPDATE finance.purchases SET transaction_id = $1 WHERE transaction_id = $2',
      [row.id, old.id],
    )
    await client.query(
      `UPDATE finance.slips SET transaction_id = $1, created_transaction = false
       WHERE transaction_id = $2`,
      [row.id, old.id],
    )
    await client.query('DELETE FROM finance.transactions WHERE id = $1', [old.id])
  }
}

/* ---------------- Gallery: every slip, by who received the money ---------------- */

/** Money that came in has the user as its receiver, so it is a group of its own. */
const GROUP = `CASE WHEN s.incoming THEN 'in' WHEN s.payee IS NULL THEN 'none'
  ELSE 'to:' || lower(s.payee) END`
const KEPT = `s.state IN ('open', 'linked')`

export async function listReceivers(q: string): Promise<Receiver[]> {
  const { rows } = await (
    await getFinancePool()
  ).query<Receiver>(
    `SELECT ${GROUP} AS key, max(s.payee) AS name, count(*)::int AS slips,
       coalesce(sum(s.amount), 0.00) AS total, to_char(max(s.date), 'YYYY-MM-DD') AS last,
       (array_agg(s.id ORDER BY s.date DESC NULLS LAST, s.id DESC))[1:3] AS covers
     FROM finance.slips s WHERE ${KEPT} AND ($1 = '' OR strpos(lower(s.payee), lower($1)) > 0)
     GROUP BY 1 ORDER BY count(*) DESC, max(s.date) DESC NULLS LAST, 1`,
    [q],
  )
  return rows
}

/** Null: there is no slip of this receiver. */
export async function getReceiver(key: string, page: number): Promise<SlipPage | null> {
  const pool = await getFinancePool()
  const { rows } = await pool.query<{ name: string | null; total: number; sum: Money }>(
    `SELECT max(s.payee) AS name, count(*)::int AS total, coalesce(sum(s.amount), 0.00) AS sum
     FROM finance.slips s WHERE ${KEPT} AND ${GROUP} = $1`,
    [key],
  )
  const [{ name, total, sum }] = rows
  if (total === 0) return null
  const totalPages = Math.ceil(total / SLIPS_PER_PAGE)
  const shown = Math.min(Math.max(1, page), totalPages)
  const { rows: slips } = await pool.query<Slip>(
    `${SELECT} WHERE ${KEPT} AND ${GROUP} = $1
     ORDER BY s.date DESC NULLS LAST, s.time DESC NULLS LAST, s.id DESC LIMIT $2 OFFSET $3`,
    [key, SLIPS_PER_PAGE, (shown - 1) * SLIPS_PER_PAGE],
  )
  return { key, name, total, sum, slips, page: shown, totalPages }
}

/** Also for the slips that come later; a name that exists already joins the two. */
export async function renameReceiver(key: string, name: string): Promise<boolean> {
  return inTransaction(async (client) => {
    // One spelling for the whole group, also in capitals.
    await client.query('UPDATE finance.slips SET payee = $1 WHERE lower(payee) = lower($1)', [name])
    const { rowCount } = await client.query(
      `UPDATE finance.slips s SET payee = $2 WHERE ${KEPT} AND ${GROUP} = $1`,
      [key, name],
    )
    return Boolean(rowCount)
  })
}
