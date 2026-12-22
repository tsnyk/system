import type { PoolClient } from 'pg'

import { listBookPurchases } from '@/apps/books/purchases'
import { listItemPurchases } from '@/apps/items/purchases'

import { getSettings } from './db/purchases'
import { inTransaction } from './db/pool'
import type { PurchaseKind, PurchaseOverview, PurchaseSource } from './types'

type Ref = { kind: PurchaseKind; refId: number }
/** `auto`: adds new ones if the user wants that. `all`: every waiting one. Or exactly these. */
type Pull = 'auto' | 'all' | Ref[]
/** What only Books and Items know. */
export type SourceOverview = Pick<PurchaseOverview, 'waiting' | 'removed' | 'withoutPrice'>

const keyOf = ({ kind, refId }: Ref) => `${kind} ${refId}`

/**
 * Brings the purchases in line with Books and Items: changes are followed, and one whose book or
 * item is gone or has no price is deleted. If either app fails, nothing changes.
 */
export async function syncPurchases(pull: Pull): Promise<SourceOverview & { added: number }> {
  return inTransaction(async (client) => {
    // Locked before reading, or an older reading could undo a newer one.
    await client.query("SELECT pg_advisory_xact_lock(hashtext('finance.purchases'))")
    const [books, items] = await Promise.all([listBookPurchases(), listItemPurchases()])
    const sources = [...books.purchases, ...items.purchases]
    await followSources(client, sources)

    const { rows } = await client.query<Ref & { removed: boolean }>(
      'SELECT kind, ref_id AS "refId", removed FROM finance.purchases',
    )
    const known = new Map(rows.map((row) => [keyOf(row), row.removed]))
    const waiting = sources.filter((source) => !known.has(keyOf(source)))
    const removed = sources.filter((source) => known.get(keyOf(source)))

    let wanted: PurchaseSource[]
    if (Array.isArray(pull)) {
      const refs = new Set(pull.map(keyOf))
      // Also removed ones: this is how they come back.
      wanted = [...waiting, ...removed].filter((source) => refs.has(keyOf(source)))
    } else {
      wanted = pull === 'all' || (await getSettings(client)).autoPull ? waiting : []
    }
    await add(client, wanted)

    const added = new Set(wanted.map(keyOf))
    const left = (source: PurchaseSource) => !added.has(keyOf(source))
    return {
      added: added.size,
      waiting: waiting.filter(left),
      removed: removed.filter(left),
      withoutPrice: { books: books.withoutPrice, items: items.withoutPrice },
    }
  })
}

const SOURCES = `jsonb_to_recordset($1::jsonb) AS s (
  kind text, "refId" int, title text, amount numeric(14, 2), currency text, "boughtOn" date)`

async function followSources(client: PoolClient, sources: PurchaseSource[]) {
  const json = JSON.stringify(sources)
  await client.query(
    `DELETE FROM finance.purchases p WHERE NOT EXISTS (
       SELECT FROM ${SOURCES} WHERE s.kind = p.kind AND s."refId" = p.ref_id)`,
    [json],
  )
  await client.query(
    `UPDATE finance.purchases p
     SET title = s.title, amount = s.amount, currency = s.currency, bought_on = s."boughtOn"
     FROM ${SOURCES}
     WHERE s.kind = p.kind AND s."refId" = p.ref_id
       AND (p.title, p.amount, p.currency, p.bought_on)
         IS DISTINCT FROM (s.title, s.amount, s.currency, s."boughtOn")`,
    [json],
  )
}

async function add(client: PoolClient, sources: PurchaseSource[]) {
  if (sources.length === 0) return
  await client.query(
    `INSERT INTO finance.purchases (kind, ref_id, title, amount, currency, bought_on)
     SELECT s.kind, s."refId", s.title, s.amount, s.currency, s."boughtOn" FROM ${SOURCES}
     ORDER BY s."boughtOn", s.kind, s."refId"
     ON CONFLICT (kind, ref_id) DO UPDATE SET removed = false`,
    [JSON.stringify(sources)],
  )
}
