import { formatDay, formatPeriod, plural, today } from '../format'
import { bankLine } from '../labels'
import type { Account } from '../types'

import type { BatchFile } from './batch'
import { accountKey, newRows } from './batch-rules'

/** Rows that saving adds. */
export const newRowsOf = ({ preview }: BatchFile): number => (preview ? newRows(preview) : 0)

/** Can be ticked: it was read, is not saved yet, and has something new. */
export const canSave = (file: BatchFile): boolean =>
  (file.state === 'ready' || file.state === 'known') && newRowsOf(file) > 0

/** "Kasikornbank ··1234 · 1 Nov 2026 – 30 Nov 2026 · 45 rows" */
export function statementLine({ preview }: BatchFile): string | null {
  if (!preview) return null
  const { bank, accountLast4, from, to, rows } = preview.statement
  return [
    bankLine({ bank, last4: accountLast4 }),
    formatPeriod(from, to),
    plural(rows.length, 'row'),
  ]
    .filter(Boolean)
    .join(' · ')
}

/** "42 new, 3 already saved" */
export function countLine(file: BatchFile): string {
  const saved = file.preview?.duplicates ?? 0
  const fresh = `${newRowsOf(file).toLocaleString('en')} new`
  return saved > 0 ? `${fresh}, ${saved.toLocaleString('en')} already saved` : fresh
}

/** Why a file starts unticked, or null. */
export function knownText(file: BatchFile): string | null {
  const { preview } = file
  if (!preview) return null
  if (preview.importedBefore)
    return `Imported on ${formatDay(today(new Date(preview.importedBefore.createdAt)))}`
  const { rows } = preview.statement
  return rows.length > 0 && newRowsOf(file) === 0 ? 'Everything is saved already' : null
}

/** "84 transactions added, 3 skipped as duplicates" */
export function savedText(results: { added: number; skipped: number }[]): string {
  const added = results.reduce((sum, result) => sum + result.added, 0)
  const skipped = results.reduce((sum, result) => sum + result.skipped, 0)
  return (
    `${plural(added, 'transaction')} added` +
    (skipped > 0 ? `, ${skipped.toLocaleString('en')} skipped as duplicates` : '')
  )
}

/** Two files cover the same days of one account, so the second may add less than its preview says. */
export function mayOverlap(files: BatchFile[], accounts: Account[]): boolean {
  return files.some(({ preview, target }, index) =>
    files.slice(index + 1).some((other) => {
      if (!preview || !target || !other.preview || !other.target) return false
      if (accountKey(target, accounts) !== accountKey(other.target, accounts)) return false
      const [a, b] = [preview.statement, other.preview.statement]
      // Without a period nothing is known.
      if (!a.from || !a.to || !b.from || !b.to) return true
      return a.from <= b.to && b.from <= a.to
    }),
  )
}
