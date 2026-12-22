import { describe, expect, test } from 'vitest'
import { isbnEquivalent, isThaiIsbn, validateIsbn } from '@/apps/books/isbn'

describe('validateIsbn', () => {
  test('valid ISBN-13 (Thai, from SE-ED)', () => {
    const r = validateIsbn('9786165756693')
    expect(r).toMatchObject({
      valid: true,
      format: 'ISBN-13',
      normalizedIsbn: '9786165756693',
      isbn10: '6165756697',
    })
    expect(isThaiIsbn(r.normalizedIsbn!)).toBe(true)
  })
  test('valid ISBN-10 converts to 13', () => {
    const r = validateIsbn('4088725093')
    expect(r).toMatchObject({
      valid: true,
      format: 'ISBN-10',
      isbn10: '4088725093',
      normalizedIsbn: '9784088725093',
    })
  })
  test('ISBN-10 with X check digit', () => {
    const r = validateIsbn('080442957X')
    expect(r.valid).toBe(true)
    expect(r.normalizedIsbn).toBe('9780804429573')
    expect(validateIsbn('080442957x').valid).toBe(true)
  })
  test('bad checksum is rejected, never corrected', () => {
    const r = validateIsbn('9786165756694')
    expect(r).toMatchObject({ valid: false, errorCode: 'INVALID_CHECKSUM', normalizedIsbn: null })
    expect(validateIsbn('4088725094').errorCode).toBe('INVALID_CHECKSUM')
  })
  test('hyphens, spaces and ISBN prefix are stripped', () => {
    expect(validateIsbn('978-616-5756-69-3').normalizedIsbn).toBe('9786165756693')
    expect(validateIsbn(' ISBN 978 0 7475 3269 9 ').normalizedIsbn).toBe('9780747532699')
  })
  test('invalid length', () => {
    expect(validateIsbn('97861657566').errorCode).toBe('INVALID_LENGTH')
  })
  test('non-book EAN', () => {
    const r = validateIsbn('4901234567894')
    expect(r).toMatchObject({
      valid: false,
      errorCode: 'NOT_A_BOOK_BARCODE',
      format: 'EAN-13-NON-BOOK',
    })
  })
  test('ISMN (979-0) is not an ISBN', () => {
    expect(validateIsbn('9790060115615').errorCode).toBe('ISMN_NOT_ISBN')
  })
  test('empty / invalid characters', () => {
    expect(validateIsbn('').errorCode).toBe('EMPTY')
    expect(validateIsbn('   ').errorCode).toBe('EMPTY')
    expect(validateIsbn('97861657X6693').errorCode).toBe('INVALID_CHARACTERS')
    expect(validateIsbn('abc').errorCode).toBe('INVALID_CHARACTERS')
  })
  test('equivalence 10 <-> 13', () => {
    expect(isbnEquivalent('4-08-872509-3', '9784088725093')).toBe(true)
    expect(isbnEquivalent('9784088725093', '9786165756693')).toBe(false)
  })
})
