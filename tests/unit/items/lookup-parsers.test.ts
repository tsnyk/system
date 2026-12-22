import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import { hasTypo, normalizeBarcode } from '@/apps/items/lookup/barcode'
import { guessCategory } from '@/apps/items/lookup/category'
import {
  AnimateBangkokProvider,
  parsePage,
  parseSearch,
  photoUrl,
  withPage,
} from '@/apps/items/lookup/providers/animate-bangkok'
import {
  AnimateInternationalProvider,
  parseProduct,
  parseSuggestions,
} from '@/apps/items/lookup/providers/animate-international'
import { parseItems } from '@/apps/items/lookup/providers/upcitemdb'

const fixture = (name: string) => readFileSync(`tests/fixtures/items/${name}`, 'utf8')
const search = (barcode: string) =>
  parseSearch(fixture(`animate_bangkok_search_${barcode}.html`), barcode)

describe('barcodes', () => {
  it.each([
    ['4582819850473', '4582819850473'],
    ['4 582819 850473', '4582819850473'],
    ['978-4-08-880123-0', '9784088801230'],
    ['4901234567894', '4901234567894'],
    ['49123456', '49123456'],
    ['036000291452', '0036000291452'], // UPC-A
    ['0036000291452', '0036000291452'],
  ])('accepts %s', (text, barcode) => expect(normalizeBarcode(text)).toBe(barcode))

  it.each(['', '4582819850474', '036000291453', '49123457', '123', 'ABC-123', '0000000000000'])(
    'refuses %s',
    (text) => expect(normalizeBarcode(text)).toBeNull(),
  )

  it('tells a typing mistake from another kind of number', () => {
    expect(hasTypo('4582819850474')).toBe(true)
    expect(hasTypo('45828198')).toBe(true)
    expect(hasTypo('4582819850473')).toBe(false)
    expect(hasTypo('45828')).toBe(false)
    expect(hasTypo('ABC-123')).toBe(false)
  })
})

describe('categories', () => {
  it.each([
    ['Acrylic Keychain', 'keychain'],
    ['アクリルキーホルダー', 'keychain'],
    ['พวงกุญแจอะคริลิค', 'keychain'],
    ['Rubber Strap', 'keychain'],
    ['Foil Stamped Acrylic Stand Decora Fashion', 'acrylic_stand'],
    ['アクリルスタンド', 'acrylic_stand'],
    ['Korotto Acrylic Figure / Tamama', 'acrylic_stand'],
    ['Acrylic Mirror Sticker', 'sticker'],
    ['Random Can Badge', 'badge'],
    ['缶バッジ', 'badge'],
    ['Single Clear File', 'clear_file'],
    ['Random Clear Card', 'card'],
    ['ぬいぐるみ', 'plush'],
    ['フィギュア', 'figure'],
    ['Nendoroid Choso [Basic]', 'figure'],
    ['Goods - T-shirt', 'apparel'],
    ['Goods - Pouch', 'bag'],
  ])('%s is %s', (text, category) => expect(guessCategory(text)).toBe(category))

  it('stays open when nothing says it', () => {
    expect(guessCategory('MASCOT LOCKER CUBE!!', 'Goods', undefined)).toBeUndefined()
    expect(guessCategory('Goods - Card Case')).toBeUndefined()
  })
})

describe('animate Bangkok', () => {
  it('reads the product with exactly this barcode', () => {
    const [found, ...others] = search('4582819850473')
    expect(others).toEqual([])
    expect(found).toEqual({
      source: 'animate_bangkok',
      sourceName: 'animate Bangkok',
      match: 'exact',
      name: 'Jujutsu Kaisen - Nendoroid Choso [Basic]',
      series: 'Jujutsu Kaisen',
      category: 'figure',
      store: 'animate Bangkok',
      storeUrl: 'https://animatebkk-online.com/product/jujutsu-kaisen---nendoroid-choso-%5Bbasic',
      price: '1036.00',
      currency: 'THB',
      releaseOn: '2027-07-31',
      photoUrl:
        'https://animatebkk-online.com/wp-content/uploads/shares/Figure/2026-34/4582819850473.jpg',
    })
  })

  it('adds series and character from the product page', () => {
    const page = parsePage(fixture('animate_bangkok_product_nendoroid_choso.html'))!
    expect(page).toMatchObject({
      skus: ['4582819850473'],
      categories: ['Figure', 'Nendoroid'],
      tags: ['Pre-Order', 'Jujutsu Kaisen', 'Choso'],
      releaseOn: '2027-07-31',
      price: '1036.00',
    })
    expect(withPage(search('4582819850473')[0], page)).toMatchObject({
      series: 'Jujutsu Kaisen',
      characters: ['Choso'],
      category: 'figure',
    })
  })

  it('takes the kind from the product, not from the name of the series', () => {
    // "CARDCAPTOR SAKURA CLEAR CARD - ACRYLIC STAND SYAORAN VER."
    expect(search('4543815128324')).toMatchObject([
      { category: 'acrylic_stand', series: 'CARDCAPTOR SAKURA CLEAR CARD', price: '295.00' },
    ])
  })

  it('prefers the plain number over later rounds of the same product', () => {
    const products = search('9784088801230')
    expect(products).toHaveLength(1)
    expect(products[0].name).toMatch(/^\[Shueisha\]/)
  })

  it('uses the newest round when there is nothing else, and drops its note', () => {
    const html = fixture('animate_bangkok_search_9784088801230.html').replace(
      '"sku":"9784088801230"',
      '"sku":"other"',
    )
    expect(parseSearch(html, '9784088801230')).toMatchObject([
      { match: 'exact', name: "Rebo to Dlive Amano Akira Character's Visual Book" },
    ])
  })

  it('never calls another number exact', () => {
    const html = (sku: string) =>
      fixture('animate_bangkok_search_4582819850473.html').replace(
        '"sku":"4582819850473"',
        `"sku":"${sku}"`,
      )
    expect(parseSearch(html('SET-4582819850473'), '4582819850473')).toMatchObject([
      { match: 'similar' },
    ])
    expect(parseSearch(html('14582819850473'), '4582819850473')).toEqual([])
    expect(parseSearch(html(''), '4582819850473')).toEqual([])
  })

  it('finds nothing, and notices when the page is no longer what it was', () => {
    expect(search('4901234567894')).toEqual([])
    expect(() => parseSearch('<html></html>', '4901234567894')).toThrow(/changed/)
    const other = fixture('animate_bangkok_search_4582819850473.html')
    expect(() => parseSearch(other, '4901234567894')).toThrow(/changed/)
  })

  it('reads a page with several designs, each with its own barcode', () => {
    const page = parsePage(fixture('animate_bangkok_product_haikyu_acrylic_stand.html'))!
    expect(page).toMatchObject({
      name: 'Haikyu - School Festival Acrylic Stand',
      price: '523.00',
      releaseOn: undefined,
    })
    expect(page.skus).toHaveLength(5)
    expect(page.skus).toContain('4524395027979')
  })

  it('accepts photos only from its upload folder', () => {
    const upload = 'animatebkk-online.com/wp-content/uploads/shares/Goods 2026/a+b.jpg'
    expect(photoUrl(`http://${upload}`)).toBe(`https://${upload.replace(' ', '%20')}`)
    for (const url of [
      'https://evil.example/wp-content/uploads/a.jpg',
      'https://animatebkk-online.com.evil.example/wp-content/uploads/a.jpg',
      'https://animatebkk-online.com/wp-content/uploads/../../auth/logout',
      'https://animatebkk-online.com:8443/wp-content/uploads/a.jpg',
      'file:///wp-content/uploads/a.jpg',
      null,
    ])
      expect(photoUrl(url)).toBeUndefined()
  })

  it('recognises links to products', () => {
    const key = (url: string) => new AnimateBangkokProvider().linkKey(new URL(url))
    expect(key('https://www.animatebkk-online.com/product/a-%5Bb?x=1')).toBe('a-[b')
    expect(key('https://animatebkk-online.com/products?s=1')).toBeNull()
    expect(key('https://animatebkk-online.com/product/%E0%A4')).toBeNull()
    expect(key('https://example.com/product/a')).toBeNull()
  })
})

describe('animate.shop', () => {
  it('reads a product, without its price: it is not where the item was bought', () => {
    expect(parseSuggestions(fixture('animate_shop_suggest_4570232597693.json'))).toEqual([
      '11164061',
    ])
    const text = fixture('animate_shop_product_11164061.json')
    expect(parseProduct(text, '4570232597693')).toEqual({
      source: 'animate_international',
      sourceName: 'animate.shop',
      match: 'exact',
      name: 'Cosmic Princess Kaguya! Nendoroid Yachiyo Runami',
      brand: 'Good Smile Company',
      series: 'Cosmic Princess Kaguya!',
      category: 'figure',
      storeUrl: 'https://www.animate.shop/products/11164061',
      releaseOn: undefined, // "May 2027 (TBA)"
    })
    expect(parseProduct(text, '4582819850473')?.match).toBe('similar')
  })

  it('says when it is a whole box', () => {
    expect(
      parseProduct(fixture('animate_shop_box_4550621822025.json'), '4550621822025'),
    ).toMatchObject({
      match: 'exact',
      name: 'Attack on Titan Acrylic Badge Collection / Glasses style (box of 6)',
      series: 'Attack on Titan',
      category: 'badge',
    })
  })

  it('recognises links to products', () => {
    const key = (url: string) => new AnimateInternationalProvider().linkKey(new URL(url))
    expect(key('https://www.animate.shop/collections/new/products/11164061?v=1')).toBe('11164061')
    expect(key('https://www.animate.shop/products/a%2Fb')).toBeNull()
    expect(key('https://example.com/products/1')).toBeNull()
  })
})

it('reads UPCitemdb', () => {
  const text = fixture('upcitemdb_4580416904223.json')
  expect(parseItems(text, '4580416904223')).toEqual([
    {
      source: 'upcitemdb',
      sourceName: 'UPCitemdb',
      match: 'exact',
      name: 'Good Smile #820 Naruto Shippuden Nendoroid Itachi Uchiha Authentic ? New',
      brand: 'Good Smile Company',
      category: 'figure',
    },
  ])
  expect(parseItems(text, '4582819850473')).toEqual([])
  expect(parseItems(fixture('upcitemdb_empty.json'), '4582819850473')).toEqual([])
  expect(() => parseItems('{"code":"TOO_FAST"}', '4582819850473')).toThrow(/changed/)
})
