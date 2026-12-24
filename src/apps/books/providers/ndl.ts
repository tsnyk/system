/**
 * National Diet Library Search (ndlsearch.ndl.go.jp) — Japanese books, including the newest and the
 * volume numbers of manga. VERIFIED live 2026-12-24.
 *
 * A public API without a key: GET /api/opensearch?isbn=<isbn> → RSS, one item per library that has it.
 * It answers 429, or not at all, while too many people anywhere use it. That is tried again a few times
 * and not counted as a limit of ours; and it is asked only when no other source has the book.
 */
import type { NormalizedRecord } from '../types'
import type { RateLimitPolicy } from '../config'
import { isbnPrefixesOf } from '../language'
import { safeUrl } from '../url'
import { catalogueName, cleanList, normalizeDate, normalizeIsbnList } from '../discovery/text'
import { ProviderError, safeFetch } from './fetcher'
import { elements, texts } from './markup'
import type { MetadataProvider, ProviderContext } from './types'

const HOSTS = ['ndlsearch.ndl.go.jp']
const TRIES = 4
const TIMEOUT_MS = 6000

const KANJI = '〇一二三四五六七八九'
/** "巻一", "第十二巻", "１２" → "12"; null when it holds no number. */
export function japaneseVolume(text: string | undefined): string | undefined {
  const plain = text?.normalize('NFKC') ?? ''
  const digits = plain.match(/\d{1,4}/)?.[0]
  if (digits) return String(Number(digits))
  const [, tens, ten, ones] =
    plain
      .match(/([一二三四五六七八九])?(十)?([一二三四五六七八九])?/g)
      ?.filter(Boolean)[0]
      ?.match(/^([一二三四五六七八九]?)(十?)([一二三四五六七八九]?)$/) ?? []
  if (!tens && !ten && !ones) return undefined
  if (!ten) return String(KANJI.indexOf(tens || ones))
  return String((tens ? KANJI.indexOf(tens) : 1) * 10 + (ones ? KANJI.indexOf(ones) : 0))
}

export function normalizeNdl(rss: string, isbn13: string): NormalizedRecord | null {
  const records = elements(rss, 'item').flatMap(({ body }): NormalizedRecord[] => {
    const first = (name: string) => texts(body, name)[0]?.normalize('NFKC')
    const isbns = normalizeIsbnList(texts(body, 'identifier'))
    // `title` is there twice: once for RSS, once as Dublin Core.
    const name = first('title')
    if (!name || !isbns.includes(isbn13)) return []
    const volumeNumber = japaneseVolume(first('volume'))
    const pages = Number(first('extent')?.match(/(\d+)\s*p/)?.[1])
    const price = first('price')
      ?.match(/([\d,]+)\s*円/)?.[1]
      .replaceAll(',', '')
    return [
      {
        providerId: 'ndl',
        providerName: 'National Diet Library',
        providerUrl: safeUrl(texts(body, 'link')[0], HOSTS),
        isbn13,
        isbns,
        title: volumeNumber ? `${name} ${volumeNumber}` : name,
        volumeNumber,
        series: volumeNumber && name,
        authors: cleanList(
          // "尾田/栄一郎" or "尾田, 栄一郎"
          texts(body, 'creator').map((creator) => catalogueName(creator.replace('/', ', '))),
        ),
        publisher: first('publisher'),
        publicationDate: normalizeDate(first('issued')?.replaceAll('.', '-')),
        pageCount: pages > 0 ? pages : undefined,
        country: 'JP',
        price: price && `${price} JPY`,
      },
    ]
  })
  // The libraries describe the same book; the one that says most is used.
  const facts = (record: NormalizedRecord) =>
    Object.values(record).filter((value) => value !== undefined).length
  return records.sort((a, b) => facts(b) - facts(a))[0] ?? null
}

export class NdlProvider implements MetadataProvider {
  readonly providerId = 'ndl' as const
  readonly providerName = 'National Diet Library'
  readonly region = 'intl' as const
  readonly sourceKind = 'national_library' as const
  readonly supports = ['isbn'] as const
  readonly verified = true
  readonly fallback = true
  readonly allowHosts = HOSTS
  readonly isbnPrefixes = isbnPrefixesOf('ja')

  getRateLimitPolicy(): RateLimitPolicy {
    return { minIntervalMs: 1500, maxPerMinute: 30 }
  }

  async searchByIsbn(isbn13: string, ctx: ProviderContext): Promise<NormalizedRecord[]> {
    for (let attempt = 0; attempt < TRIES; attempt++) {
      const { status, text } = await safeFetch(
        { ...ctx, timeoutMs: Math.min(ctx.timeoutMs, TIMEOUT_MS) },
        `https://ndlsearch.ndl.go.jp/api/opensearch?isbn=${isbn13}&cnt=5`,
        { allowHosts: HOSTS, passStatuses: [429] },
      )
      if (status === 429) continue
      if (!text.includes('<channel>'))
        throw new ProviderError('unexpected_response', 'NDL Search answer changed')
      const record = normalizeNdl(text, isbn13)
      return record ? [record] : []
    }
    throw new ProviderError('provider_unavailable', 'NDL Search is busy', 429)
  }
}
