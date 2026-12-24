/**
 * ISBN / EAN-13 normalization and validation.
 * Pure, dependency-free; used by both backend and frontend (local validation only).
 * Never corrects checksums or fabricates digits.
 */

export type IsbnFormat = 'ISBN-10' | 'ISBN-13' | 'EAN-13-NON-BOOK' | 'UNKNOWN'

export type IsbnErrorCode =
  | 'EMPTY'
  | 'INVALID_CHARACTERS'
  | 'INVALID_LENGTH'
  | 'INVALID_CHECKSUM'
  | 'NOT_A_BOOK_BARCODE'
  | 'ISMN_NOT_ISBN'

export interface IsbnValidationResult {
  valid: boolean
  originalInput: string
  /** Always the ISBN-13 form when valid; null otherwise. */
  normalizedIsbn: string | null
  isbn10: string | null
  isbn13: string | null
  format: IsbnFormat
  validationMessage: string
  errorCode: IsbnErrorCode | null
}

/** Characters users / scanners commonly add: spaces, hyphens, dots, underscores, NBSP, "ISBN" prefix. */
export function stripIsbnFormatting(input: string): string {
  return input
    .normalize('NFKC')
    .replace(/^\s*(isbn(-1[03])?|ean)\s*:?\s*/i, '')
    .replace(/[\s ​\-‐‑‒–—_.]/g, '')
    .toUpperCase()
}

export function isbn10CheckDigit(first9: string): string {
  let sum = 0
  for (let i = 0; i < 9; i++) sum += (10 - i) * Number(first9[i])
  const r = (11 - (sum % 11)) % 11
  return r === 10 ? 'X' : String(r)
}

export function isbn13CheckDigit(first12: string): string {
  let sum = 0
  for (let i = 0; i < 12; i++) sum += Number(first12[i]) * (i % 2 === 0 ? 1 : 3)
  return String((10 - (sum % 10)) % 10)
}

export function isValidIsbn10(s: string): boolean {
  return /^\d{9}[\dX]$/.test(s) && isbn10CheckDigit(s.slice(0, 9)) === s[9]
}

export function isValidEan13(s: string): boolean {
  return /^\d{13}$/.test(s) && isbn13CheckDigit(s.slice(0, 12)) === s[12]
}

export function isbn10To13(isbn10: string): string {
  const core = `978${isbn10.slice(0, 9)}`
  return core + isbn13CheckDigit(core)
}

/** Only 978-prefixed ISBN-13s have an ISBN-10 equivalent. */
export function isbn13To10(isbn13: string): string | null {
  if (!isbn13.startsWith('978')) return null
  const core = isbn13.slice(3, 12)
  return core + isbn10CheckDigit(core)
}

export function validateIsbn(input: string): IsbnValidationResult {
  const originalInput = input ?? ''
  const base = {
    originalInput,
    normalizedIsbn: null,
    isbn10: null,
    isbn13: null,
  } as const
  const fail = (
    errorCode: IsbnErrorCode,
    validationMessage: string,
    format: IsbnFormat = 'UNKNOWN',
  ): IsbnValidationResult => ({ ...base, valid: false, format, errorCode, validationMessage })

  const s = stripIsbnFormatting(originalInput)
  if (!s) return fail('EMPTY', 'Enter an ISBN-10 or ISBN-13.')
  if (!/^[\dX]+$/.test(s) || (s.includes('X') && !(s.length === 10 && s.indexOf('X') === 9))) {
    return fail(
      'INVALID_CHARACTERS',
      'An ISBN may only contain digits (and X as the last character of an ISBN-10).',
    )
  }

  if (s.length === 10) {
    if (!isValidIsbn10(s)) {
      return fail(
        'INVALID_CHECKSUM',
        `ISBN-10 check digit is wrong (expected ${isbn10CheckDigit(s.slice(0, 9))}, got ${s[9]}). Check for a typo.`,
        'ISBN-10',
      )
    }
    const isbn13 = isbn10To13(s)
    return {
      ...base,
      valid: true,
      format: 'ISBN-10',
      errorCode: null,
      normalizedIsbn: isbn13,
      isbn10: s,
      isbn13,
      validationMessage: `Valid ISBN-10. ISBN-13: ${isbn13}`,
    }
  }

  if (s.length === 13) {
    if (s.includes('X')) return fail('INVALID_CHARACTERS', 'A 13-digit ISBN cannot contain X.')
    if (!isValidEan13(s)) {
      return fail(
        'INVALID_CHECKSUM',
        `ISBN-13/EAN-13 check digit is wrong (expected ${isbn13CheckDigit(s.slice(0, 12))}, got ${s[12]}). Check for a typo.`,
        'ISBN-13',
      )
    }
    if (s.startsWith('9790')) {
      return fail(
        'ISMN_NOT_ISBN',
        'This is an ISMN (printed music), not an ISBN.',
        'EAN-13-NON-BOOK',
      )
    }
    if (!s.startsWith('978') && !s.startsWith('979')) {
      return fail(
        'NOT_A_BOOK_BARCODE',
        'Valid EAN-13 barcode, but not a book (ISBN barcodes start with 978 or 979). Some Thai books carry a separate store barcode; scan the one labelled ISBN.',
        'EAN-13-NON-BOOK',
      )
    }
    return {
      ...base,
      valid: true,
      format: 'ISBN-13',
      errorCode: null,
      normalizedIsbn: s,
      isbn13: s,
      isbn10: isbn13To10(s),
      validationMessage: 'Valid ISBN-13.',
    }
  }

  return fail('INVALID_LENGTH', `ISBN must be 10 or 13 characters; got ${s.length}.`)
}

/** Thai registration group: 978-616, 978-611 and the older 978-974. */
export function isThaiIsbn(isbn13: string): boolean {
  return /^978(?:616|611|974)/.test(isbn13)
}

/** Whether a source that knows only some ISBNs is worth asking; without prefixes it knows all. */
export const hasIsbnPrefix = (isbn13: string, prefixes?: readonly string[]) =>
  !prefixes || prefixes.some((prefix) => isbn13.startsWith(prefix))

/** True when two ISBN strings (10 or 13) identify the same book number. */
export function isbnEquivalent(a: string, b: string): boolean {
  const va = validateIsbn(a)
  const vb = validateIsbn(b)
  return va.valid && vb.valid && va.normalizedIsbn === vb.normalizedIsbn
}
