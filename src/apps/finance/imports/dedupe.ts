import { createHash } from 'node:crypto'

import type { StatementRow } from '../types'

/**
 * One key per row, unique within the account, so a row of an overlapping statement is recognized.
 *
 * With a balance, date + amount + balance identify a row. Time and text are left out on purpose:
 * the PDF and the CSV of the same bank write them differently. Without a balance, time and text
 * have to do.
 *
 * Rows that are still equal (two 20-baht coffees) are numbered in the order of the statement. If
 * another statement shows only the first of them, because it was made earlier that day, the first
 * is skipped and the second is added. This works because statements begin with the start of a day;
 * only one that began between two equal rows would lose the later one.
 */
export function rowKeys(rows: StatementRow[]): string[] {
  const seen = new Map<string, number>()
  return rows.map(({ date, time, amount, balance, description }) => {
    const parts =
      balance === null
        ? [date, amount, time, description.normalize('NFC').replace(/\s+/g, ' ').trim()]
        : [date, amount, balance]
    const key = JSON.stringify(parts)
    const occurrence = (seen.get(key) ?? 0) + 1
    seen.set(key, occurrence)
    return createHash('sha256').update(`${key}#${occurrence}`).digest('base64url')
  })
}
