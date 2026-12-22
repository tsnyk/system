import { describe, expect, it } from 'vitest'

import {
  bookCreateSchema,
  bookListSchema,
  bookPatchSchema,
  termNameSchema,
} from '@/apps/books/schema'

describe('category and tags of a book', () => {
  it('are trimmed, and blank ones dropped', () => {
    expect(
      bookCreateSchema.parse({ title: 'A', category: ' Manga ', tags: [' x ', ' ', 'y'] }),
    ).toMatchObject({ category: 'Manga', tags: ['x', 'y'] })
    expect(bookCreateSchema.parse({ title: 'A', category: ' ' }).category).toBeNull()
  })

  it('keep "unchanged" and "cleared" apart in a patch', () => {
    expect(bookPatchSchema.parse({ title: 'A' })).toEqual({ title: 'A' })
    const cleared = { category: null, tags: null, authors: null, series: null }
    expect(bookPatchSchema.parse(cleared)).toEqual(cleared)
    expect(bookPatchSchema.parse({ tags: [] })).toEqual({ tags: [] })
  })

  it('have limits', () => {
    const tags = (list: string[]) => bookPatchSchema.safeParse({ tags: list }).success
    expect(tags(['x'.repeat(100)])).toBe(true)
    expect(tags(['x'.repeat(101)])).toBe(false)
    expect(tags(Array(51).fill('x'))).toBe(false)
    expect(tags(['a\0'])).toBe(false)
  })
})

describe('termNameSchema', () => {
  it('needs a name and stores accents in one form', () => {
    expect(termNameSchema.safeParse('  ').success).toBe(false)
    expect(termNameSchema.parse(' Cafe\u0301 ')).toBe('Caf\u00e9')
  })
})

describe('bookListSchema', () => {
  it('reads filters from URL parameters and ignores empty ones', () => {
    expect(bookListSchema.parse({})).toEqual({ q: '', sort: 'recent', page: 1, limit: 48 })
    expect(
      bookListSchema.parse({ q: ' a ', category: 'Manga', tag: '', series: ' S ', page: '2' }),
    ).toEqual({ q: 'a', category: 'Manga', series: 'S', sort: 'recent', page: 2, limit: 48 })
  })

  it('refuses repeated and unknown values', () => {
    expect(bookListSchema.safeParse({ tag: ['a', 'b'] }).success).toBe(false)
    expect(bookListSchema.safeParse({ sort: 'price' }).success).toBe(false)
  })
})
