import { expect, it } from 'vitest'

import { identifyEdition } from '@/apps/books/discovery/stages'
import { isbn13CheckDigit } from '@/apps/books/isbn'
import { editionLanguage, isbnLanguage } from '@/apps/books/language'

import { rec } from '../../helpers/books'

const isbn = (prefix: string) => {
  const core = prefix.padEnd(12, '1')
  return core + isbn13CheckDigit(core)
}

it.each([
  ['978616', 'th'],
  ['978974', 'th'],
  ['9784', 'ja'],
  ['9780', 'en'],
  ['9798', 'en'],
  ['9782', 'fr'],
  ['9783', 'de'],
  ['9787', 'zh'],
  ['97911', 'ko'],
  ['97881', null],
])('%s… is %s', (prefix, language) => expect(isbnLanguage(isbn(prefix))).toBe(language))

it('reads an ISBN-10 too, and nothing from an invalid number', () => {
  expect(isbnLanguage('4-08-872509-3')).toBe('ja')
  expect(isbnLanguage('9786165756694')).toBeNull()
  expect(isbnLanguage(null)).toBeNull()
})

it('checks the ISBN before what the source says', () => {
  expect(editionLanguage(isbn('978616'), 'ja')).toBe('th')
  expect(editionLanguage(isbn('9784'), 'th')).toBe('ja')
  expect(editionLanguage(isbn('9783'), 'en')).toBe('en')
  expect(editionLanguage(isbn('9783'))).toBe('de')
  expect(editionLanguage(null, 'th')).toBe('th')
})

it('sees a Japanese book in a Thai shop as Japanese', () => {
  const record = rec('seed', { isbn13: isbn('9784'), title: 'วันพีซ (ภาษาญี่ปุ่น)' })
  expect(identifyEdition(record)).toMatchObject({ isThai: false, edition: 'original_japanese' })
})
