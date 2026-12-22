/**
 * Reads bank statements (PDF, CSV/TSV, XLSX) into rows that were checked against the running
 * balance. Runs on the server; nothing from a file is logged or kept.
 *
 * NO LAYOUT WAS CHECKED WITH A REAL FILE HERE. They were reconstructed in December 2026 from:
 * - Kasikornbank, SCB: written descriptions of masked real statements and column positions in open
 *   source (github.com/JoKunGz007/personal-finance-app docs/*_CONTRACT.md,
 *   github.com/teerapata/thai-bank-statement-extractor, github.com/wirunrom/finjar-api-reference)
 * - Krungthai: the same repositories (their authors read real files; the positions are invented)
 * - Bangkok Bank, Krungsri, ttb, GSB: only the line patterns of open-source parsers
 *   (github.com/calavelas/finc-statement-parsers)
 * - CSV and XLSX exports: assumed column names, no source
 * The reader therefore relies on column names, the kind of each value and the balances, not on
 * fixed positions, and turns whatever it cannot confirm into a warning.
 */
import type { ParsedStatement } from '../types'
import { decodeText, parseCsv } from './csv'
import { LIMITS, StatementError } from './errors'
import { readPdf } from './pdf'
import { readPdfTable } from './pdf-table'
import { reconcile } from './reconcile'
import { readSheetTable } from './sheet-table'
import { readXlsx } from './xlsx'

export { StatementError, type StatementErrorCode } from './errors'

const startsWith = (bytes: Uint8Array, ...magic: number[]) =>
  magic.every((byte, i) => bytes[i] === byte)

/** The header may stand behind a few stray bytes. */
function isPdf(bytes: Uint8Array): boolean {
  return Buffer.from(bytes.subarray(0, 1024)).includes('%PDF-')
}

function fromSheets(sheets: string[][][]): ParsedStatement {
  let empty: unknown = null
  for (const sheet of sheets) {
    const table = readSheetTable(sheet)
    if (!table) continue
    try {
      return reconcile(table)
    } catch (error) {
      if (!(error instanceof StatementError) || error.code !== 'unreadable') throw error
      empty ??= error
    }
  }
  if (empty) throw empty
  throw new StatementError(
    'unsupported',
    'No statement table was found in this file. It needs a heading line with a date and an amount.',
  )
}

export async function parseStatement(file: {
  name: string
  bytes: Uint8Array
  password?: string
}): Promise<ParsedStatement> {
  const { bytes } = file
  if (bytes.length > LIMITS.bytes)
    throw new StatementError(
      'too-large',
      'This file is larger than 15 MB. Export a shorter period.',
    )
  if (!bytes.length) throw new StatementError('unreadable', 'This file is empty.')

  if (isPdf(bytes)) {
    const pages = await readPdf(bytes, file.password)
    if (pages.flat().length < 5)
      throw new StatementError(
        'unreadable',
        'This PDF has no text, probably because it is a scan. Download the statement from your bank instead.',
      )
    const table = readPdfTable(pages)
    if (!table)
      throw new StatementError(
        'unsupported',
        'No transaction table was found in this PDF. Is it a bank statement?',
      )
    return reconcile(table)
  }
  if (startsWith(bytes, 0x50, 0x4b, 0x03, 0x04)) return fromSheets(readXlsx(bytes))
  if (startsWith(bytes, 0xd0, 0xcf, 0x11, 0xe0))
    throw new StatementError(
      'unsupported',
      'Old or protected Excel files cannot be read. Open the file and save it as CSV or as .xlsx without a password.',
    )
  const text = decodeText(bytes)
  if (text === null || /^\s*<(?:!doctype|html|\?xml|table)/i.test(text))
    throw new StatementError(
      'unsupported',
      'This file type is not supported. Use the PDF of your bank, a CSV or an Excel file (.xlsx).',
    )
  return fromSheets([parseCsv(text)])
}
