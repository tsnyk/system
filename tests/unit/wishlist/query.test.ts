import { describe, expect, it } from 'vitest'

import {
  describeWishes,
  parseWishQuery,
  selectWishes,
  sumWishes,
  wishlistHref,
  wishTotals,
} from '@/apps/wishlist/query'

import { bookWish, itemWish } from './wishes'

const WISHES = [
  bookWish(
    { id: 1, title: 'Blue Period 10', price: '250.00', createdAt: '2026-01-03T00:00:00.000Z' },
    { authors: ['Tsubasa Yamaguchi'] },
  ),
  bookWish({ id: 2, title: 'Blue Period 9', createdAt: '2026-01-02T00:00:00.000Z' }),
  itemWish(
    {
      id: 1,
      title: 'arona keychain',
      price: '350.10',
      quantity: 3,
      createdAt: '2026-01-04T00:00:00.000Z',
    },
    { characters: ['Arona'], tags: ['Blue Archive'] },
  ),
  itemWish({ id: 2, title: 'Plush', price: '3000.00', currency: 'JPY' }),
]
const titles = (params: Record<string, string>) =>
  selectWishes(WISHES, parseWishQuery(params)).shown.map(({ title }) => title)

describe('the URL', () => {
  it('leaves out what is at its default', () => {
    expect(wishlistHref({ q: '', sort: 'recent' })).toBe('/-/wishlist')
    expect(wishlistHref({ q: 'a b', kind: 'book', sort: 'price' })).toBe(
      '/-/wishlist?q=a+b&kind=book&sort=price',
    )
  })

  it('ignores what is not valid', () => {
    expect(parseWishQuery({ q: ['  one ', 'two'], kind: 'car', sort: 'size' })).toEqual({
      q: 'one',
      kind: undefined,
      sort: 'recent',
    })
    expect(parseWishQuery({ kind: 'item', sort: 'name' })).toEqual({
      q: '',
      kind: 'item',
      sort: 'name',
    })
  })
})

describe('what is shown', () => {
  it('searches every word in all fields, and counts both kinds whatever the filter', () => {
    expect(titles({ q: 'BLUE' })).toEqual(['arona keychain', 'Blue Period 10', 'Blue Period 9'])
    expect(titles({ q: 'period yama' })).toEqual(['Blue Period 10'])
    const { shown, counts } = selectWishes(WISHES, parseWishQuery({ q: 'blue', kind: 'item' }))
    expect(shown).toHaveLength(1)
    expect(counts).toEqual({ book: 2, item: 1 })
  })

  it('sorts by date, name and price', () => {
    expect(titles({})).toEqual(['arona keychain', 'Blue Period 10', 'Blue Period 9', 'Plush'])
    expect(titles({ sort: 'name' })).toEqual([
      'arona keychain',
      'Blue Period 9',
      'Blue Period 10',
      'Plush',
    ])
    // JPY apart from THB; without a price last.
    expect(titles({ sort: 'price' })).toEqual([
      'Plush',
      'arona keychain',
      'Blue Period 10',
      'Blue Period 9',
    ])
  })
})

it('adds up price × quantity per currency', () => {
  const plain = (text: string) => text.replace(/ /g, ' ')
  expect(wishTotals(WISHES).map(plain)).toEqual(['¥3,000', 'THB 1,300.30'])
  expect(plain(describeWishes(WISHES))).toBe('4 wishes · ¥3,000 + THB 1,300.30 · 1 without a price')
  expect(describeWishes([WISHES[1]], 'nine')).toBe('1 wish matching “nine”')
})

it('adds up without rounding errors, and without wishes that have no price', () => {
  const wish = (price: string | null, quantity: number, currency = 'THB') =>
    itemWish({ id: 1, title: 'A', price, quantity, currency })
  expect(sumWishes([])).toEqual([])
  expect(sumWishes([wish(null, 5)])).toEqual([])
  expect(
    sumWishes([wish('0.10', 1), wish('0.20', 1), wish('1.15', 3), wish('0.00', 2, 'EUR')]),
  ).toEqual([
    { currency: 'EUR', amount: '0.00' },
    { currency: 'THB', amount: '3.75' },
  ])
})
