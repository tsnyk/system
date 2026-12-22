import { readFileSync } from 'node:fs'

import { beforeEach, describe, expect, it, vi } from 'vitest'

import { USER_AGENT } from '@/apps/books/providers/fetcher'
import { emptyForm, type FieldKey } from '@/apps/items/form'
import { ImageError } from '@/apps/items/images'
import { applyOffer, conflicts, offerFrom } from '@/apps/items/lookup/offer'
import { AnimateBangkokProvider } from '@/apps/items/lookup/providers/animate-bangkok'
import { AnimateInternationalProvider } from '@/apps/items/lookup/providers/animate-international'
import { UpcItemDbProvider } from '@/apps/items/lookup/providers/upcitemdb'
import { ItemLookup } from '@/apps/items/lookup/service'
import type { LookupProduct } from '@/apps/items/lookup/types'

const fixture = (name: string) => readFileSync(`tests/fixtures/items/${name}`, 'utf8')
const CHOSO = '4582819850473'
const BANGKOK = 'https://animatebkk-online.com'
const PHOTO = `${BANGKOK}/wp-content/uploads/shares/Figure/2026-34/${CHOSO}.jpg`

type Answer = () => Response | Promise<Response>

function setup(answers: Record<string, Answer>) {
  let now = 1_800_000_000_000
  const calls: { url: string; at: number; init?: RequestInit }[] = []
  const entries = new Map<string, { value: string; until: number }>()
  const existing = { current: null as { id: number; name: string } | null }
  const save = vi.fn(async (_data: Buffer) => ({ file: 'x.webp', width: 1, height: 1 }))
  const lookup = new ItemLookup({
    providers: [
      new AnimateBangkokProvider(),
      new AnimateInternationalProvider(),
      new UpcItemDbProvider(),
    ],
    store: {
      get: async (key) => {
        const entry = entries.get(key)
        return entry && entry.until > now ? entry.value : null
      },
      set: async (key, value, ttlSec) => {
        entries.set(key, { value, until: now + ttlSec * 1000 })
      },
      findItem: async () => existing.current,
    },
    clock: {
      now: () => now,
      sleep: async (ms) => {
        now += ms
      },
    },
    fetch: async (url, init) => {
      calls.push({ url, at: now, init })
      const answer = Object.entries(answers).find(([start]) => url.startsWith(start))
      if (!answer) throw new Error(`Unexpected request: ${url}`)
      return answer[1]()
    },
    save,
  })
  return {
    lookup,
    calls,
    save,
    existing,
    answers,
    hosts: () => calls.map(({ url }) => new URL(url).hostname),
    pass: (seconds: number) => {
      now += seconds * 1000
    },
  }
}

const page = (name: string) => () => new Response(fixture(name))
/** The search page for a number the shop does not have. */
const nothing = (barcode: string) => () =>
  new Response(`let products = []; \n    let _search = '${barcode}'; `)
const NOWHERE = {
  'https://www.animate.shop/search': () =>
    Response.json({ resources: { results: { products: [] } } }),
  'https://api.upcitemdb.com/': page('upcitemdb_empty.json'),
}
const FOUND = {
  [`${BANGKOK}/products?s=`]: page(`animate_bangkok_search_${CHOSO}.html`),
  [`${BANGKOK}/product/`]: page('animate_bangkok_product_nendoroid_choso.html'),
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

describe('searching', () => {
  it('asks animate Bangkok first and stops when it has the product', async () => {
    const { lookup, calls } = setup(FOUND)
    const result = await lookup.byBarcode(CHOSO)
    expect(result).toMatchObject({
      products: [{ match: 'exact', series: 'Jujutsu Kaisen', characters: ['Choso'] }],
      sources: [{ source: 'animate_bangkok', status: 'found' }],
      existing: null,
    })
    expect(calls.map(({ url }) => url)).toEqual([
      `${BANGKOK}/products?s=${CHOSO}`,
      `${BANGKOK}/product/jujutsu-kaisen---nendoroid-choso-%5Bbasic`,
    ])
    expect(calls[1].at - calls[0].at).toBeGreaterThanOrEqual(2000)
    expect(calls[0].init?.headers).toMatchObject({ 'User-Agent': USER_AGENT })
  })

  it('remembers what it found for 14 days', async () => {
    const { lookup, calls, pass } = setup(FOUND)
    await lookup.byBarcode(CHOSO)
    pass(13 * 86_400)
    expect((await lookup.byBarcode(CHOSO)).products).toHaveLength(1)
    expect(calls).toHaveLength(2)
    pass(2 * 86_400)
    await lookup.byBarcode(CHOSO)
    expect(calls).toHaveLength(4)
  })

  it('remembers for 12 hours that nothing was found, unless asked again', async () => {
    const { lookup, calls } = setup({ [`${BANGKOK}/products`]: nothing(CHOSO), ...NOWHERE })
    const result = await lookup.byBarcode(CHOSO)
    expect(result.products).toEqual([])
    expect(result.sources.map(({ status }) => status)).toEqual(Array(3).fill('not_found'))
    await lookup.byBarcode(CHOSO)
    expect(calls).toHaveLength(3)
    await lookup.byBarcode(CHOSO, { again: true })
    expect(calls).toHaveLength(6)
  })

  it('goes on to the next source, and checks the barcode of what that one suggests', async () => {
    const barcode = '4570232597693'
    const { lookup } = setup({
      [`${BANGKOK}/products`]: nothing(barcode),
      'https://www.animate.shop/search': page('animate_shop_suggest_4570232597693.json'),
      'https://www.animate.shop/products/': page('animate_shop_product_11164061.json'),
    })
    expect(await lookup.byBarcode(barcode)).toMatchObject({
      products: [{ source: 'animate_international', match: 'exact' }],
    })
  })

  it('drops a suggestion with another barcode', async () => {
    const { lookup } = setup({
      ...NOWHERE,
      [`${BANGKOK}/products`]: nothing(CHOSO),
      'https://www.animate.shop/search': page('animate_shop_suggest_4570232597693.json'),
      'https://www.animate.shop/products/': page('animate_shop_product_11164061.json'),
    })
    expect((await lookup.byBarcode(CHOSO)).products).toEqual([])
  })

  it('leaves a source alone after an error, and longer after 429', async () => {
    let status = 503
    const { lookup, hosts, pass } = setup({
      ...NOWHERE,
      [`${BANGKOK}/products`]: () =>
        new Response('', { status, headers: { 'retry-after': '1800' } }),
    })
    const bangkok = () => hosts().filter((host) => host === 'animatebkk-online.com').length
    const state = async () => (await lookup.byBarcode(CHOSO)).sources[0].status
    expect(await state()).toBe('failed')
    expect(await state()).toBe('paused')
    expect(bangkok()).toBe(1)
    pass(121)
    status = 429
    expect(await state()).toBe('failed')
    pass(1700)
    expect(await state()).toBe('paused')
    pass(200)
    expect(await state()).toBe('failed')
    expect(bangkok()).toBe(3)
  })

  it('keeps the product when only its page fails', async () => {
    const { lookup, answers } = setup({
      ...FOUND,
      [`${BANGKOK}/product/`]: () => new Response('', { status: 500 }),
    })
    expect(Object.keys(answers)).toHaveLength(2)
    expect((await lookup.byBarcode(CHOSO)).products).toMatchObject([
      { match: 'exact', name: 'Jujutsu Kaisen - Nendoroid Choso [Basic]' },
    ])
  })

  it('never follows a redirect to another host', async () => {
    const { lookup, hosts } = setup({
      ...NOWHERE,
      [`${BANGKOK}/products`]: () =>
        new Response(null, { status: 302, headers: { location: 'http://169.254.169.254/' } }),
    })
    expect((await lookup.byBarcode(CHOSO)).sources[0].status).toBe('failed')
    expect(hosts()).not.toContain('169.254.169.254')
  })

  it('tells about an item that is already there', async () => {
    const { lookup, existing } = setup(FOUND)
    existing.current = { id: 3, name: 'Choso' }
    expect(await lookup.byBarcode(CHOSO)).toMatchObject({
      existing: { id: 3, name: 'Choso' },
      products: [{ match: 'exact' }],
    })
  })
})

describe('links', () => {
  const link = `${BANGKOK}/product/haikyu---school-festival-acrylic-stand`
  const answers = {
    [`${BANGKOK}/product/`]: page('animate_bangkok_product_haikyu_acrylic_stand.html'),
  }

  it('is exact only when the page has the barcode', async () => {
    const { lookup } = setup(answers)
    expect((await lookup.byLink(link, '4524395027979')).products).toMatchObject([
      { match: 'exact', series: 'HAIKYU!!', category: 'acrylic_stand', price: '523.00' },
    ])
    expect((await lookup.byLink(link, CHOSO)).products).toMatchObject([{ match: 'similar' }])
    expect((await lookup.byLink(link, null)).products).toMatchObject([{ match: 'similar' }])
  })

  it.each([
    'https://example.com/product/a',
    'http://127.0.0.1/product/a',
    'https://animatebkk-online.com/auth/logout',
    'nonsense',
  ])('refuses %s without a request', async (url) => {
    const { lookup, calls } = setup({})
    await expect(lookup.byLink(url, CHOSO)).rejects.toThrow(/Paste the link/)
    expect(calls).toEqual([])
  })
})

describe('the shop’s photo', () => {
  it('goes through the photo pipeline', async () => {
    const { lookup, save } = setup({ [PHOTO]: () => new Response(new Uint8Array([0xff, 0xd8])) })
    expect(await lookup.photo(PHOTO)).toEqual({ file: 'x.webp', width: 1, height: 1 })
    // Bytes, not text: 0xff would not survive that.
    expect([...save.mock.calls[0][0]]).toEqual([0xff, 0xd8])
  })

  it('is left out when it is missing, not a picture, or somewhere else', async () => {
    const { lookup, save, calls, answers } = setup({
      [PHOTO]: () => new Response('', { status: 404 }),
    })
    expect(await lookup.photo(PHOTO)).toBeNull()
    answers[PHOTO] = () => new Response('<html>')
    save.mockRejectedValueOnce(new ImageError('Use a JPEG'))
    expect(await lookup.photo(PHOTO)).toBeNull()
    expect(calls).toHaveLength(2)
    expect(await lookup.photo('https://evil.example/wp-content/uploads/a.jpg')).toBeNull()
    expect(calls).toHaveLength(2)
  })
})

describe('filling in the form', () => {
  const product: LookupProduct = {
    source: 'animate_bangkok',
    sourceName: 'animate Bangkok',
    match: 'exact',
    name: 'New',
    series: 'Haikyu',
    price: '350.00',
    currency: 'THB',
  }
  const none = new Set<FieldKey>()

  it('counts only what was typed as a conflict', () => {
    const initial = { ...emptyForm(), series: 'From the item before' }
    const offer = offerFrom(product)
    expect(conflicts(initial, initial, none, offer)).toEqual([])
    const form = { ...initial, name: 'Mine', price: '350' }
    expect(conflicts(form, initial, none, offer)).toEqual(['name'])
    expect(conflicts(form, initial, new Set<FieldKey>(['name']), offer)).toEqual([])
  })

  it('keeps what the user wants to keep, a price with its currency', () => {
    const form = { ...emptyForm(), price: '1200', currency: 'JPY', notes: 'n' }
    const kept = applyOffer(form, none, offerFrom(product), new Set<FieldKey>(['price']))
    expect(kept.form).toMatchObject({ name: 'New', price: '1200', currency: 'JPY', notes: 'n' })
    expect(kept.filled.has('price')).toBe(false)
  })

  it('removes what an earlier product filled in', () => {
    const first = applyOffer(emptyForm(), none, offerFrom(product))
    const second = applyOffer(
      first.form,
      first.filled,
      offerFrom({ ...product, name: 'Other', series: undefined, price: undefined }),
    )
    expect(second.form).toMatchObject({ name: 'Other', series: '', price: '', currency: 'THB' })
  })
})
