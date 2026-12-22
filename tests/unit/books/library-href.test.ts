import { expect, it } from 'vitest'

import { libraryHref } from '@/apps/books/library-href'

it('leaves out empty and default values', () => {
  expect(libraryHref({})).toBe('/-/books')
  expect(libraryHref({ q: '', category: undefined, sort: 'recent', page: 1 })).toBe('/-/books')
})

it('writes every filter, safely encoded', () => {
  const url = new URL(
    libraryHref({
      q: 'a & b',
      category: 'Manga',
      tag: '100%',
      series: 'วันพีซ',
      author: 'O?',
      publisher: 'P#',
      language: 'th',
      sort: 'title',
      page: 3,
    }),
    'https://system.test',
  )
  expect(url.pathname).toBe('/-/books')
  expect(Object.fromEntries(url.searchParams)).toEqual({
    q: 'a & b',
    category: 'Manga',
    tag: '100%',
    series: 'วันพีซ',
    author: 'O?',
    publisher: 'P#',
    language: 'th',
    sort: 'title',
    page: '3',
  })
})

it('writes down any order chosen within a series', () => {
  expect(libraryHref({ series: 'X', sort: 'recent' })).toBe('/-/books?series=X&sort=recent')
  expect(libraryHref({ series: 'X' })).toBe('/-/books?series=X')
})
