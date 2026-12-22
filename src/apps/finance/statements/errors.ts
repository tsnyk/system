export type StatementErrorCode = 'password' | 'unsupported' | 'unreadable' | 'too-large'

/** The message is shown to the user; it never contains anything from the file. */
export class StatementError extends Error {
  readonly code: StatementErrorCode
  constructor(code: StatementErrorCode, message: string) {
    super(message)
    this.name = 'StatementError'
    this.code = code
  }
}

export const LIMITS = {
  bytes: 15 * 1024 * 1024,
  pages: 200,
  rows: 20_000,
  /** text runs in a PDF, or cells in a table */
  pieces: 1_000_000,
  /** characters of one text run or cell that are looked at */
  textLength: 1_000,
  warnings: 20,
  pdfMs: 60_000,
} as const

export function tooManyRows(): StatementError {
  return new StatementError(
    'too-large',
    `This statement has more than ${LIMITS.rows.toLocaleString('en')} rows. Export a shorter period.`,
  )
}
