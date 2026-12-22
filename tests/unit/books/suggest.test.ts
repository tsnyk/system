import { describe, expect, it } from 'vitest'

import { buildPrompt, readAnswer } from '@/apps/books/ai/suggest'

const vocabulary = { tags: ['Yuri/GL', 'Romance'], allowNew: true }
const read = (books: unknown, options = vocabulary) =>
  Object.fromEntries(readAnswer({ books }, [1, 2], options))

describe('AI tags', () => {
  it('keeps the spelling of existing tags, once each', () => {
    expect(read([{ id: 1, tags: ['yuri/gl', 'YURI/GL', ' School '] }])).toEqual({
      1: ['Yuri/GL', 'School'],
    })
  })

  it('drops new tags when they are not allowed', () => {
    expect(
      read([{ id: 1, tags: ['School', 'romance'] }], { ...vocabulary, allowNew: false }),
    ).toEqual({ 1: ['Romance'] })
  })

  it('ignores other books, unusable names and too many tags', () => {
    const many = ['A', 'B', 'C', 'D', 'E', 'F', 'G']
    expect(
      read([
        null,
        { id: 3, tags: ['A'] },
        { id: 1, tags: ['', 5, 'a, b', 'x'.repeat(41)] },
        { id: 2, tags: many },
      ]),
    ).toEqual({ 1: [], 2: many.slice(0, 6) })
  })

  it.each([null, 'text', {}, { books: 'x' }, { books: [{ id: 1 }] }])('survives %j', (answer) => {
    expect(readAnswer(answer, [1], vocabulary).size).toBe(0)
  })

  it('sends only what is needed to recognize a book', () => {
    const book = {
      id: 1,
      title: 'Bloom Into You',
      originalTitle: null,
      series: null,
      authors: ['Nakatani'],
      publisher: null,
      category: 'Manga',
      genres: [],
      subjects: [],
      description: 'x'.repeat(2000),
      isbn13: '9786165756693',
    }
    const prompt = buildPrompt([book], vocabulary)
    expect(prompt).toContain('Bloom Into You')
    expect(prompt).toContain('"existingTags":["Yuri/GL","Romance"]')
    expect(prompt).not.toContain(book.isbn13)
    expect(prompt).not.toContain('x'.repeat(601))
  })
})
