import { describe, expect, it } from 'vitest'

import { planCleanup, stripPlace, type CleanableBook } from '@/apps/books/cleanup'

describe('shop name in front of a title', () => {
  it.each([
    ['[ศรีนครินทร์] การ์ตูน A เล่ม 2', 'การ์ตูน A เล่ม 2'],
    ['[สตูล] การ์ตูน A เล่ม 3', 'การ์ตูน A เล่ม 3'],
    [' [ พระราม 2 ]One Piece', 'One Piece'],
  ])('is removed: %s', (title, clean) => expect(stripPlace(title)).toBe(clean))

  it.each([
    '[Oshi no Ko] เล่ม 2',
    '[เกมรัก] เล่ม 2',
    '[สตูล]',
    '[ฉบับพิเศษ] One Piece',
    'One Piece [สตูล]',
    'การ์ตูน A (หรือว่า!?) เล่ม 2',
  ])('is not seen in %s', (title) => expect(stripPlace(title)).toBe(title))
})

describe('cleanup', () => {
  const NAME = 'คนที่เธอปิ๊ง ความจริงไม่ใช่ผู้ชาย'
  const options = { series: [NAME, `[สตูล] การ์ตูน ${NAME}`], categories: ['Manga', 'Light novel'] }
  const book = (over: Partial<CleanableBook>): CleanableBook => ({
    id: 1,
    title: `การ์ตูน ${NAME} เล่ม 3`,
    series: NAME,
    volumeNumber: '3',
    category: 'Manga',
    language: 'th',
    isbn13: '9786166240979',
    genres: [],
    subjects: [],
    format: null,
    ...over,
  })
  const changes = (over: Partial<CleanableBook>) =>
    Object.fromEntries(
      planCleanup([book(over)], options).flatMap((plan) =>
        plan.changes.map(({ field, to }) => [field, to]),
      ),
    )

  it('puts the book into the series of the other volumes', () => {
    const title = `[สตูล] การ์ตูน ${NAME} เล่ม 3`
    const clean = { title: `การ์ตูน ${NAME} เล่ม 3`, series: NAME }
    expect(changes({ title, series: `[สตูล] การ์ตูน ${NAME}` })).toEqual(clean)
    expect(changes({ title, series: null })).toEqual(clean)
  })

  it('keeps what the user chose', () => {
    expect(changes({})).toEqual({})
    expect(changes({ series: null })).toEqual({})
    expect(changes({ title: '[สตูล] การ์ตูน A เล่ม 1', series: 'Mine', category: 'Art' })).toEqual({
      title: 'การ์ตูน A เล่ม 1',
    })
  })

  it('fills in the language from the ISBN', () => {
    expect(changes({ language: null })).toEqual({ language: 'th' })
    expect(changes({ language: null, isbn13: null })).toEqual({})
  })

  it('fills in a missing category', () => {
    expect(changes({ category: null })).toEqual({ category: 'Manga' })
    expect(changes({ title: 'Dune', series: null, category: null })).toEqual({})
  })
})
