import type { PoolClient } from 'pg'

import { rowKeys } from '../imports/dedupe'
import type { ImportDone } from '../imports/request'
import { FinanceError } from '../errors'
import type {
  AccountInput,
  ImportPreview,
  ImportSummary,
  ImportTarget,
  ParsedStatement,
} from '../types'
import { insertAccount } from './accounts'
import { replaceSlipPayments } from './slips'
import { loadCategorizer } from './categories'
import { getFinancePool, inTransaction } from './pool'

export async function listImports(): Promise<ImportSummary[]> {
  const pool = await getFinancePool()
  const { rows } = await pool.query<Omit<ImportSummary, 'createdAt'> & { createdAt: Date }>(
    `SELECT i.id, i.account_id AS "accountId", a.name AS "accountName", i.file_name AS "fileName",
       to_char(i.from_date, 'YYYY-MM-DD') AS "from", to_char(i.to_date, 'YYYY-MM-DD') AS "to",
       i.added, i.created_at AS "createdAt"
     FROM finance.imports i JOIN finance.accounts a ON a.id = i.account_id ORDER BY i.id DESC`,
  )
  return rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }))
}

/** Saves nothing. Without `account` it is about the one the statement probably belongs to. */
export async function previewImport(
  statement: ParsedStatement,
  fileHash: string,
  account?: number,
): Promise<ImportPreview> {
  const pool = await getFinancePool()
  const accounts = await pool.query<{ id: number }>(
    account === undefined
      ? `SELECT id FROM finance.accounts WHERE bank = $1 AND last4 = $2 AND currency = $3
         ORDER BY id LIMIT 1`
      : 'SELECT id FROM finance.accounts WHERE id = $1',
    account === undefined
      ? [statement.bank, statement.accountLast4, statement.currency]
      : [account],
  )
  const accountId = accounts.rows[0]?.id ?? null
  if (account !== undefined && accountId === null) {
    throw new FinanceError('This account no longer exists.')
  }

  const saved = await pool.query<{ duplicates: number }>(
    `SELECT count(*)::int AS duplicates FROM finance.transactions
     WHERE account_id = $1 AND dedupe_key = ANY($2::text[])`,
    [accountId, rowKeys(statement.rows)],
  )
  const before = await pool.query<{ importId: number; accountName: string; createdAt: Date }>(
    `SELECT i.id AS "importId", a.name AS "accountName", i.created_at AS "createdAt"
     FROM finance.imports i JOIN finance.accounts a ON a.id = i.account_id
     WHERE i.file_hash = $1 ORDER BY i.id DESC LIMIT 1`,
    [fileHash],
  )
  const [earlier] = before.rows
  return {
    statement,
    accountId,
    duplicates: saved.rows[0].duplicates,
    importedBefore: earlier ? { ...earlier, createdAt: earlier.createdAt.toISOString() } : null,
  }
}

/** Banks put the account number in file names; only its last four digits may be kept. */
export function safeFileName(name: string): string {
  const base = clean(name.replace(/^.*[\\/]/, ''), 200)
  return (
    base.replace(
      /(?<!\d)(?:\d{10,}|\d{3}-\d-\d{5}-\d)(?!\d)/g,
      (digits) => `x${digits.replaceAll('-', '').slice(-4)}`,
    ) || 'statement'
  )
}

export async function saveImport(
  target: ImportTarget,
  fileName: string,
  statement: ParsedStatement,
  fileHash: string,
): Promise<ImportDone> {
  const { rows, currency } = statement
  if (rows.length === 0) throw new FinanceError('No transactions were found in this file.')

  return inTransaction(async (client) => {
    const accountId = await lockAccount(client, target, statement)
    const account = await client.query<{ currency: string }>(
      `UPDATE finance.accounts SET last4 = CASE WHEN bank = $2 THEN coalesce(last4, $3) ELSE last4 END
       WHERE id = $1 RETURNING currency`,
      [accountId, statement.bank, statement.accountLast4],
    )
    if (account.rows[0].currency !== currency) {
      throw new FinanceError(
        `The statement is in ${currency}, but the account is in ${account.rows[0].currency}.`,
      )
    }

    const days = rows.map((row) => row.date).sort()
    const created = await client.query<{ id: number }>(
      `INSERT INTO finance.imports (account_id, file_name, from_date, to_date, file_hash)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [
        accountId,
        safeFileName(fileName),
        statement.from ?? days[0],
        statement.to ?? days.at(-1),
        fileHash,
      ],
    )
    const importId = created.rows[0].id

    const categoryOf = await loadCategorizer(client)
    const keys = rowKeys(rows)
    const values = rows.map((row, i) => {
      const text = {
        type: row.type === null ? null : clean(row.type, 200) || null,
        description: clean(row.description, 2000),
        channel: row.channel === null ? null : clean(row.channel, 200) || null,
      }
      return {
        ...text,
        position: i,
        key: keys[i],
        date: row.date,
        time: row.time,
        amount: row.amount,
        balance: row.balance,
        category: categoryOf({ ...text, amount: row.amount }),
      }
    })
    // Ordered, so that ids follow the statement.
    const inserted = await client.query(
      `INSERT INTO finance.transactions (account_id, import_id, currency, dedupe_key, date, time,
         amount, balance, type, description, channel, category_id)
       SELECT $1::int, $2::int, $3::text, r.key, r.date, r.time, r.amount, r.balance, r.type, r.description,
         r.channel, r.category
       FROM jsonb_to_recordset($4::jsonb)
         AS r (position int, key text, date date, time time, amount numeric, balance numeric,
           type text, description text, channel text, category int)
       ORDER BY r.position
       ON CONFLICT (account_id, dedupe_key) DO NOTHING`,
      [accountId, importId, currency, JSON.stringify(values)],
    )
    const added = inserted.rowCount ?? 0
    const skipped = rows.length - added
    if (added === 0) {
      // Nothing to undo later, so it does not belong in the list of imports.
      await client.query('DELETE FROM finance.imports WHERE id = $1', [importId])
      return { importId: null, accountId, added, skipped }
    }
    await client.query('UPDATE finance.imports SET added = $2 WHERE id = $1', [importId, added])
    await replaceSlipPayments(client, importId)
    return { importId, accountId, added, skipped }
  })
}

/** Also deletes the transactions it added; their purchases become unmatched. */
export async function deleteImport(id: number): Promise<boolean> {
  return inTransaction(async (client) => {
    // Waits for an import into the same account, which may be skipping rows because of this one.
    await client.query(
      `SELECT FROM finance.accounts
       WHERE id = (SELECT account_id FROM finance.imports WHERE id = $1) FOR UPDATE`,
      [id],
    )
    const { rowCount } = await client.query('DELETE FROM finance.imports WHERE id = $1', [id])
    return rowCount === 1
  })
}

/**
 * Locks the account until the import is saved: a form sent twice then finds every row already
 * there. For the same reason a "new" account that exists by now is used instead of added again:
 * the one with the same digits, or with the same name when either has no digits (a CSV often does
 * not state them, the PDF of the same account does).
 */
async function lockAccount(
  client: PoolClient,
  target: ImportTarget,
  statement: ParsedStatement,
): Promise<number> {
  if ('accountId' in target) {
    const { rowCount } = await client.query(
      'SELECT FROM finance.accounts WHERE id = $1 FOR UPDATE',
      [target.accountId],
    )
    if (!rowCount) throw new FinanceError('This account no longer exists.')
    return target.accountId
  }
  const account: AccountInput = target.newAccount
  // Saving adds the digits of the statement to an account without any, so look for those too.
  const last4 = account.last4 ?? (account.bank === statement.bank ? statement.accountLast4 : null)
  await client.query("SELECT pg_advisory_xact_lock(hashtext('finance.accounts'))")
  const { rows } = await client.query<{ id: number }>(
    `SELECT id FROM finance.accounts
     WHERE bank = $1 AND currency = $2
       AND (last4 = $3 OR (name = $4 AND (last4 IS NULL OR $3::text IS NULL)))
     ORDER BY last4 IS NOT DISTINCT FROM $3 DESC, id LIMIT 1 FOR UPDATE`,
    [account.bank, account.currency, last4, account.name],
  )
  return rows[0]?.id ?? insertAccount(client, account)
}

/** PostgreSQL text cannot hold NUL; everything else is only tidied. */
function clean(text: string, max: number): string {
  return text.replaceAll('\0', '').normalize('NFC').trim().slice(0, max)
}
