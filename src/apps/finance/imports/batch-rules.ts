import { plural } from '../format'
import { BANK_LABEL } from '../labels'
import type { Account, AccountInput, ImportPreview, ImportTarget, ParsedStatement } from '../types'
import type { BatchFile } from './batch'

export const MAX_FILES = 50

/** The account that is suggested when a statement belongs to none that exists. */
export const newAccountFor = ({ bank, accountLast4, currency }: ParsedStatement): AccountInput => ({
  name: [BANK_LABEL[bank], accountLast4].filter(Boolean).join(' '),
  bank,
  last4: accountLast4,
  currency,
})

/**
 * The account a target ends up in, if it exists. Follows `lockAccount` on the server, which uses an
 * account that is there by now instead of adding it a second time.
 */
export function existingAccount(target: ImportTarget, accounts: Account[]): number | null {
  if ('accountId' in target) return target.accountId
  const { bank, currency, last4, name } = target.newAccount
  const existing = accounts.find(
    (account) =>
      account.bank === bank &&
      account.currency === currency &&
      account.last4 === last4 &&
      (last4 !== null || account.name === name.trim()),
  )
  return existing?.id ?? null
}

/** Two targets with the same key are the same account. */
export function accountKey(target: ImportTarget, accounts: Account[]): string {
  const id = existingAccount(target, accounts)
  if (id !== null || 'accountId' in target) return String(id)
  const { bank, currency, last4, name } = target.newAccount
  return JSON.stringify([bank, currency, last4 ?? { name: name.trim() }])
}

export const newRows = ({ statement, duplicates }: ImportPreview) =>
  statement.rows.length - duplicates

/** What a file that was read can do now. `choice` is what the user ticked, if anything. */
export function judge(
  preview: ImportPreview,
  choice: boolean | null,
): Pick<BatchFile, 'state' | 'selected' | 'problem'> {
  const fresh = newRows(preview) > 0
  const known = !fresh || preview.importedBefore !== null
  return { state: known ? 'known' : 'ready', selected: fresh && (choice ?? !known), problem: null }
}

export const isStatementFile = ({ name, type }: File) =>
  /\.(pdf|csv|xlsx)$/i.test(name) || type === 'application/pdf' || type === 'text/csv'

/** Why some of the chosen files were not added, or null. */
export function refusal(refused: { wrongType: string[]; twice: string[]; tooMany: number }) {
  const { wrongType, twice, tooMany } = refused
  const messages = [
    wrongType.length === 1 && `${wrongType[0]} is not a PDF, CSV or XLSX file.`,
    wrongType.length > 1 && `${plural(wrongType.length, 'file')} are not PDF, CSV or XLSX files.`,
    twice.length === 1 && `${twice[0]} was already chosen.`,
    twice.length > 1 && `${plural(twice.length, 'file')} were already chosen.`,
    tooMany > 0 &&
      `Only ${MAX_FILES} files can be imported at once. ${plural(tooMany, 'file')} not added.`,
  ].filter(Boolean)
  return messages.join(' ') || null
}

/** Compares the bytes: a hash needs crypto.subtle, which plain http does not have. */
export async function sameFile(a: File, b: File): Promise<boolean> {
  if (a.name !== b.name || a.size !== b.size) return false
  try {
    const left = new Uint8Array(await a.arrayBuffer())
    const right = new Uint8Array(await b.arrayBuffer())
    return left.every((byte, i) => byte === right[i])
  } catch {
    return a.lastModified === b.lastModified // one of them cannot be read any more
  }
}
