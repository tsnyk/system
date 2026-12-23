import type { FinanceOverview, Month } from '../types'
import { listAccounts } from './accounts'
import { getFinancePool } from './pool'

/**
 * Everything that counts, once: transactions, and purchases no transaction pays for. The category
 * decides the side, so a refund in an expense category lowers its spending instead of being
 * income; without a category the sign decides. Transfers count on neither side.
 */
const ENTRIES = `entries AS (
  SELECT t.date AS day, t.currency, t.amount, t.category_id,
    coalesce(c.kind, CASE WHEN t.amount > 0 THEN 'income' ELSE 'expense' END) AS kind
  FROM finance.transactions t LEFT JOIN finance.categories c ON c.id = t.category_id
  UNION ALL
  SELECT p.bought_on, p.currency, -p.amount, s.id, 'expense'
  FROM finance.purchases p
  LEFT JOIN (
    SELECT c.id FROM finance.settings JOIN finance.categories c ON c.id = purchase_category_id
    WHERE c.kind = 'expense'
  ) s ON true
  WHERE p.transaction_id IS NULL AND NOT p.removed
)`
const IN_MONTH = `day >= $1::date AND day < $1::date + interval '1 month'`

/** Without a month: the current one in Thailand. */
export async function getOverview(month?: Month): Promise<FinanceOverview> {
  const pool = await getFinancePool()
  const { rows: today } = await pool.query<{ month: Month }>(
    `SELECT to_char(now() AT TIME ZONE 'Asia/Bangkok', 'YYYY-MM') AS month`,
  )
  const current = today[0].month
  const selected = month ?? current
  const first = `${selected}-01`

  const [accounts, balance, months, totals, byCategory, purchases, otherCurrencies, allTime] =
    await Promise.all([
      listAccounts(),
      pool.query<{ balance: string | null }>(
        `SELECT sum(newest.balance) AS balance
         FROM finance.accounts a CROSS JOIN LATERAL (
           SELECT balance FROM finance.transactions
           WHERE account_id = a.id AND balance IS NOT NULL ORDER BY date DESC, id DESC LIMIT 1
         ) newest WHERE a.currency = 'THB'`,
      ),
      // Ends with the current month, or with the selected one if that is not among the last 12.
      pool.query<FinanceOverview['months'][number]>(
        `WITH ${ENTRIES}, last AS (
           SELECT CASE WHEN $1::date BETWEEN $2::date - interval '11 months' AND $2::date
             THEN $2::date ELSE $1::date END AS month
         )
         SELECT to_char(m, 'YYYY-MM') AS month,
           coalesce(sum(amount) FILTER (WHERE kind = 'income'), 0.00) AS income,
           coalesce(-sum(amount) FILTER (WHERE kind = 'expense'), 0.00) AS spending
         FROM last, generate_series(last.month - interval '11 months', last.month, '1 month') AS m
         LEFT JOIN entries ON currency = 'THB' AND day >= m AND day < m + interval '1 month'
         GROUP BY m ORDER BY m`,
        [first, `${current}-01`],
      ),
      pool.query<Pick<FinanceOverview, 'income' | 'spending' | 'net'>>(
        `WITH ${ENTRIES}
         SELECT coalesce(sum(amount) FILTER (WHERE kind = 'income'), 0.00) AS income,
           coalesce(-sum(amount) FILTER (WHERE kind = 'expense'), 0.00) AS spending,
           coalesce(sum(amount) FILTER (WHERE kind <> 'transfer'), 0.00) AS net
         FROM entries WHERE currency = 'THB' AND ${IN_MONTH}`,
        [first],
      ),
      pool.query<FinanceOverview['byCategory'][number]>(
        `WITH ${ENTRIES}
         SELECT category_id AS "categoryId", coalesce(c.name, 'No category') AS name,
           -sum(amount) AS amount
         FROM entries LEFT JOIN finance.categories c ON c.id = category_id
         WHERE entries.kind = 'expense' AND currency = 'THB' AND ${IN_MONTH}
         GROUP BY category_id, c.name HAVING sum(amount) <> 0
         ORDER BY sum(amount), name`,
        [first],
      ),
      pool.query<FinanceOverview['purchases']>(
        `SELECT coalesce(sum(amount) FILTER (WHERE kind = 'book'), 0.00) AS books,
           coalesce(sum(amount) FILTER (WHERE kind = 'item'), 0.00) AS items
         FROM (SELECT *, bought_on AS day FROM finance.purchases) AS p
         WHERE NOT removed AND currency = 'THB' AND ${IN_MONTH}`,
        [first],
      ),
      pool.query<FinanceOverview['otherCurrencies'][number]>(
        `WITH ${ENTRIES}
         SELECT currency, -sum(amount) AS amount FROM entries
         WHERE kind = 'expense' AND currency <> 'THB' AND ${IN_MONTH}
         GROUP BY currency HAVING sum(amount) <> 0 ORDER BY currency`,
        [first],
      ),
      pool.query<FinanceOverview['allTime']>(
        `WITH ${ENTRIES}
         SELECT coalesce(sum(amount) FILTER (WHERE kind = 'income'), 0.00) AS income,
           coalesce(-sum(amount) FILTER (WHERE kind = 'expense'), 0.00) AS spending,
           coalesce(sum(amount) FILTER (WHERE kind <> 'transfer'), 0.00) AS net,
           to_char(min(day), 'YYYY-MM-DD') AS since
         FROM entries WHERE currency = 'THB'`,
      ),
    ])

  return {
    month: selected,
    ...totals.rows[0],
    balance: balance.rows[0].balance,
    accounts,
    months: months.rows,
    byCategory: byCategory.rows,
    purchases: purchases.rows[0],
    otherCurrencies: otherCurrencies.rows,
    allTime: allTime.rows[0],
  }
}
