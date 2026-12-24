import { describe, expect, it, vi } from 'vitest'

import { buildTitlesPrompt, MAX_TITLE_LENGTH, removeParts } from '@/apps/books/ai/titles'
import { cleanLookup, type TitleAi } from '@/apps/books/clean-lookup'
import { POST as searchIsbn } from '@/app/(shell)/-/books/metadata/isbn/route'
import { POST as searchLink } from '@/app/(shell)/-/books/metadata/link/route'
import { POST as searchTitle } from '@/app/(shell)/-/books/metadata/title/route'
import { applyGuesses, applyOffer, bestOffer, emptyForm } from '@/apps/books/form'
import { cleanTitle } from '@/apps/books/title'
import type { NormalizedRecord, ProviderId } from '@/apps/books/types'

import { FakeClock, makeService, MemoryStore, MockProvider, rec } from '../../helpers/books'

// Nothing here may reach the CMS or Gemini.
vi.mock('@/apps/cms/admin/context', () => ({ getPayloadClient: vi.fn() }))
vi.mock('@/apps/cms/admin/services/ai/keys', () => ({ listAiKeys: vi.fn(), withAiKey: vi.fn() }))
const service = vi.hoisted(() => ({ getDiscovery: vi.fn(), booksRepo: { findByIsbn: vi.fn() } }))
vi.mock('@/apps/books/service', () => service)
vi.mock('@/auth/session', () => ({ getSession: async () => ({ status: 'ok' }) }))
vi.mock('@/apps/books/ai/tagger', () => ({ getBooksAiSettings: vi.fn(), hasAiKey: vi.fn() }))

const TH = '9786165756693'

describe('rules', () => {
  it.each([
    ['การ์ตูน One Piece เล่ม 100', 'One Piece เล่ม 100'],
    ['[สตูล] การ์ตูน ดาบพิฆาตอสูร เล่ม 17', 'ดาบพิฆาตอสูร เล่ม 17'],
    ['มังงะ: Blue Lock เล่ม 3 (ฉบับพิเศษ)', 'Blue Lock เล่ม 3 (ฉบับพิเศษ)'],
    ['หนังสือการ์ตูน One Piece เล่ม 3', 'One Piece เล่ม 3'],
    ['การ์ตูน/ไลท์โนเวล Re:Zero เล่ม 3', 'Re:Zero เล่ม 3'],
    ['ไลท์โนเวล Sword Art Online เล่มที่ 4', 'Sword Art Online เล่มที่ 4'],
    ['นิยายแปล Re:Zero เล่ม 4', 'Re:Zero เล่ม 4'],
    ['(พร้อมส่ง) [สตูล] การ์ตูน A เล่ม 3 ลด 10%', 'A เล่ม 3'],
    ['พร้อมส่ง One Piece เล่ม 3 (มือสอง, พร้อมส่ง)', 'One Piece เล่ม 3'],
    ['One Piece เล่ม 3 (สาขา เซ็นทรัล)', 'One Piece เล่ม 3'],
    ['One Piece เล่ม 3 (การ์ตูน)', 'One Piece เล่ม 3'],
    ['One Piece เล่ม 3 การ์ตูน', 'One Piece เล่ม 3'],
    ['การ์ตูน One Piece 100', 'One Piece 100'],
    ['การ์ตูน 20th Century Boys เล่ม 3', '20th Century Boys เล่ม 3'],
    ['การ์ตูน เพื่อนบ้าน Box Set เล่ม 1-5 (เล่มจบ)', 'เพื่อนบ้าน Box Set เล่ม 1-5 (เล่มจบ)'],
  ])('%s', (text, title) => expect(cleanTitle(text)).toEqual({ title }))

  it.each([
    'One Piece เล่ม 100',
    'Blue Lock (บลูล็อก) เล่ม 2',
    '[Oshi no Ko] เล่ม 2',
    'Re:Zero (Light Novel) Vol. 3',
    'Comic Girls เล่ม 2',
    'One Piece [ฉบับพิเศษ]',
    '100% Perfect Girl เล่ม 1',
    'เรียนวาดการ์ตูนด้วยตัวเอง',
    'ワンピース 第3巻',
    '×××HOLiC เล่ม 1',
  ])('keep %s, and are sure', (title) => expect(cleanTitle(title)).toEqual({ title }))

  it.each([
    ['การ์ตูนวันพีซ เล่ม 3', 'การ์ตูนวันพีซ เล่ม 3'],
    ['การ์ตูนที่รัก เล่ม 2', 'การ์ตูนที่รัก เล่ม 2'],
    ['นิยาย กับสังคมไทย', 'นิยาย กับสังคมไทย'],
    ['หนังสือ One Piece เล่ม 3', 'หนังสือ One Piece เล่ม 3'],
    ['หญิง มือสอง', 'หญิง มือสอง'],
    ['One Piece เล่ม 3 [สตูล]', 'One Piece เล่ม 3 [สตูล]'],
    ['การ์ตูน ดาบพิฆาตอสูร', 'ดาบพิฆาตอสูร'],
    ['การ์ตูน เล่ม 3', 'การ์ตูน เล่ม 3'],
  ])('are not sure about %s', (unsure, title) =>
    expect(cleanTitle(unsure)).toEqual({ title, unsure }),
  )

  it('know from the record that it is one of many', () => {
    expect(cleanTitle('การ์ตูน One Piece', '3')).toEqual({ title: 'One Piece' })
    expect(cleanTitle('การ์ตูน 3', '3').title).toBe('การ์ตูน 3')
  })
})

describe('answer of the AI', () => {
  it.each([
    ['การ์ตูนวันพีซ เล่ม 3', ['การ์ตูน'], 'วันพีซ เล่ม 3'],
    ['การ์ตูนที่รัก เล่ม 2', [], 'การ์ตูนที่รัก เล่ม 2'],
    ['One Piece เล่ม 3 [สตูล]', ['[สตูล]'], 'One Piece เล่ม 3'],
    ['วันพีซ เล่ม 3 มือสอง ลดราคา', ['มือสอง', 'ลดราคา'], 'วันพีซ เล่ม 3'],
    ['การ์ตูน รักการ์ตูน', ['การ์ตูน'], 'รักการ์ตูน'],
  ])('%s without %j', (text, parts, title) => expect(removeParts(text, parts)).toBe(title))

  it.each([
    ['the name', 'การ์ตูนวันพีซ เล่ม 3', ['การ์ตูนวันพีซ']],
    ['a part of the name', 'การ์ตูน One Piece Red', ['การ์ตูน', 'Red']],
    ['the volume', 'การ์ตูนวันพีซ เล่ม 3', ['การ์ตูน', 'เล่ม 3']],
    ['the edition', 'การ์ตูนวันพีซ [ฉบับพิเศษ]', ['[ฉบับพิเศษ]']],
    ['everything', 'การ์ตูน', ['การ์ตูน']],
    ['all but the volume', 'การ์ตูน เล่ม 3', ['การ์ตูน']],
    ['half a word', 'รักการ์ตูน', ['การ์ตูน']],
    ['half a syllable', 'การ์ตูนิสต์ เล่ม 1', ['การ์ตูน']],
    ['something from the middle', 'วันพีซ การ์ตูน ยอดฮิต', ['การ์ตูน']],
    ['what is not there', 'การ์ตูนวันพีซ', ['มังงะ']],
    ['a translation', 'การ์ตูนวันพีซ', 'One Piece'],
    ['nonsense', 'การ์ตูนวันพีซ', [null]],
    ['nothing at all', 'การ์ตูนวันพีซ', undefined],
  ])('is refused if it removes %s', (_, text, parts) => expect(removeParts(text, parts)).toBeNull())
})

/** Answers with these parts for every title that contains the key. */
function fakeAi(parts: Record<string, unknown>, over: Partial<TitleAi> = {}) {
  const ask = vi.fn(async (_model: string, prompt: string): Promise<unknown> => {
    const { titles } = JSON.parse(prompt.split('\n').at(-1)!) as {
      titles: { id: number; title: string }[]
    }
    return {
      titles: titles.map(({ id, title }) => ({
        id,
        remove: Object.entries(parts).find(([key]) => title.includes(key))?.[1],
      })),
    }
  })
  const clock = new FakeClock()
  const log = { info: vi.fn(), error: vi.fn() }
  const ai: TitleAi = {
    settings: async () => ({ model: 'gemini-test', cleanTitles: true }),
    hasKey: async () => true,
    ask,
    store: new MemoryStore(clock),
    log,
    timeoutMs: 1000,
    ...over,
  }
  return { ai, ask, clock, log }
}

const lookup = (...records: [ProviderId, Partial<NormalizedRecord>][]) =>
  makeService(
    records.map(([id, fields]) => new MockProvider(id, 'th', [rec(id, { isbn13: TH, ...fields })])),
  ).svc.searchByIsbn({ isbn: TH, requestId: 'r' })
const titles = ({ candidates }: Awaited<ReturnType<typeof lookup>>) =>
  candidates.map(({ record }) => record.title)

const GLUED = 'การ์ตูนวันพีซ เล่ม 3'

describe('lookup', () => {
  it('changes names only: matching, scores and the raw title stay', async () => {
    const raw = await lookup(
      [
        'seed',
        { title: 'การ์ตูน One Piece เล่ม 100', series: 'การ์ตูน One Piece', volumeNumber: '100' },
      ],
      ['naiin', { title: 'One Piece เล่ม 100' }],
    )
    const before = structuredClone(raw)
    const { ai, ask } = fakeAi({})
    const clean = await cleanLookup(raw, ai)
    expect(raw).toEqual(before)
    expect(ask).not.toHaveBeenCalled()

    expect(titles(clean)).toEqual(['One Piece เล่ม 100', 'One Piece เล่ม 100'])
    const seed = clean.candidates.findIndex(({ record }) => record.providerId === 'seed')
    expect(clean.candidates[seed].record).toEqual({
      ...raw.candidates[seed].record,
      title: 'One Piece เล่ม 100',
      series: 'One Piece',
      sourceTitle: 'การ์ตูน One Piece เล่ม 100',
    })
    const rest = ({ candidates }: typeof raw) =>
      candidates.map(({ record: _, conflicts: __, ...other }) => other)
    expect(rest(clean)).toEqual(rest(raw))

    expect(raw.aggregated?.conflicts.map(({ field }) => field)).toEqual(['title'])
    expect(clean.aggregated?.conflicts).toEqual([])
    expect(clean.aggregated?.fields.title?.value).toBe('One Piece เล่ม 100')
    expect(clean.aggregated?.fields.series?.value).toBe('One Piece')
  })

  it('still tells manga and the user’s own series from the raw title', async () => {
    const options = { categories: ['Manga', 'Light novel'], tags: [], series: ['การ์ตูน วันพีซ'] }
    for (const records of [
      [['seed', { title: GLUED }]],
      [
        ['seed', { title: GLUED }],
        ['naiin', { title: GLUED }],
      ],
    ] as Parameters<typeof lookup>[]) {
      const { ai } = fakeAi({ วันพีซ: ['การ์ตูน'] })
      const offer = bestOffer(await cleanLookup(await lookup(...records), ai))!
      const form = applyGuesses(applyOffer(emptyForm(), offer), offer, options)
      expect(form.values).toMatchObject({
        title: 'วันพีซ เล่ม 3',
        category: 'Manga',
        series: 'การ์ตูน วันพีซ',
      })
      const other = applyGuesses(applyOffer(emptyForm(), offer), offer, { ...options, series: [] })
      expect(other.values.series).toBe('วันพีซ')
    }
  })

  it('asks once for all titles, and never again for the same ones', async () => {
    const { ai, ask, clock } = fakeAi({ วันพีซ: ['การ์ตูน'], สังคม: [] })
    const found = await lookup(['seed', { title: GLUED }], ['naiin', { title: 'นิยาย กับสังคมไทย' }])
    const expected = [GLUED.replace('การ์ตูน', ''), 'นิยาย กับสังคมไทย'].sort()
    expect(titles(await cleanLookup(found, ai)).sort()).toEqual(expected)
    expect(titles(await cleanLookup(found, ai)).sort()).toEqual(expected)
    expect(ask).toHaveBeenCalledTimes(1)
    clock.advance(15 * 24 * 3600_000)
    await cleanLookup(found, ai)
    expect(ask).toHaveBeenCalledTimes(2)
  })

  it('falls back to the rules when the answer is refused, and remembers that', async () => {
    const { ai, ask } = fakeAi({ อสูร: ['การ์ตูน ดาบ'] })
    const found = await lookup(['seed', { title: 'การ์ตูน ดาบพิฆาตอสูร' }])
    expect(titles(await cleanLookup(found, ai))).toEqual(['ดาบพิฆาตอสูร'])
    expect(titles(await cleanLookup(found, ai))).toEqual(['ดาบพิฆาตอสูร'])
    expect(ask).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['turned off', { settings: async () => ({ model: 'x', cleanTitles: false }) }],
    ['without a key', { hasKey: async () => false }],
  ])('does not ask when %s', async (_, over: Partial<TitleAi>) => {
    const { ai, ask, log } = fakeAi({ อสูร: [] }, over)
    const found = await lookup(['seed', { title: 'การ์ตูน ดาบพิฆาตอสูร' }])
    expect(titles(await cleanLookup(found, ai))).toEqual(['ดาบพิฆาตอสูร'])
    expect(ask).not.toHaveBeenCalled()
    expect(log.info).toHaveBeenCalledWith('title_ai_skipped', expect.anything())
  })

  it.each([
    ['fails', async () => Promise.reject(new Error('quota'))],
    ['answers nonsense', async () => ({ titles: 'x' })],
    ['never answers', () => new Promise(() => undefined)],
  ])('uses the rules when the AI %s, and leaves it alone for a while', async (_, answer) => {
    const ask = vi.fn(answer)
    const { ai, log, clock } = fakeAi({}, { ask, timeoutMs: 30 })
    const found = await lookup(['seed', { title: 'การ์ตูน ดาบพิฆาตอสูร' }])
    const started = performance.now()
    expect(titles(await cleanLookup(found, ai))).toEqual(['ดาบพิฆาตอสูร'])
    expect(performance.now() - started).toBeLessThan(1000)
    expect(log.error).toHaveBeenCalledTimes(1)
    await cleanLookup(found, ai)
    expect(ask).toHaveBeenCalledTimes(1)
    clock.advance(121_000)
    await cleanLookup(found, ai)
    expect(ask).toHaveBeenCalledTimes(2)
  })

  it('sends titles only, and none that are too long', async () => {
    const { ai, ask } = fakeAi({ วันพีซ: ['การ์ตูน'] })
    const long = `การ์ตูน${'ก'.repeat(MAX_TITLE_LENGTH)}`
    const found = await lookup(
      ['seed', { title: GLUED, publisher: 'Secret House' }],
      ['naiin', { title: long }],
    )
    expect(titles(await cleanLookup(found, ai))).toContain(long)
    expect(ask).toHaveBeenCalledTimes(1)
    expect(ask.mock.calls[0][1]).toBe(buildTitlesPrompt([GLUED]))
    expect(buildTitlesPrompt([GLUED])).toContain(`{"titles":[{"id":0,"title":"${GLUED}"}]}`)
  })
})

it('is clean in the answer of every lookup of the dashboard', async () => {
  const record = rec('naiin', { isbn13: TH, title: 'การ์ตูน One Piece เล่ม 100' })
  const provider = Object.assign(new MockProvider('naiin', 'th', [record]), {
    linkKey: () => '1',
    getByLinkKey: async () => [record],
  })
  service.getDiscovery.mockReturnValue(makeService([provider]).svc)
  const post = async (route: typeof searchIsbn, body: object) => {
    const response = await route(
      new Request('https://cms.test/x', {
        method: 'POST',
        headers: { origin: 'https://cms.test', 'sec-fetch-site': 'same-origin' },
        body: JSON.stringify({ ...body, requestId: crypto.randomUUID() }),
      }),
    )
    return (await response.json()).data
  }
  const answers = [
    (await post(searchIsbn, { isbn: TH })).result,
    await post(searchTitle, { title: 'One Piece' }),
    await post(searchLink, { url: 'https://www.naiin.com/1' }),
  ]
  for (const answer of answers) expect(titles(answer)).toEqual(['One Piece เล่ม 100'])
})
