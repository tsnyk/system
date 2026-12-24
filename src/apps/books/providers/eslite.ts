/**
 * eslite (eslite.com) — bookstore for Taiwan and Hong Kong. VERIFIED live 2026-12-24.
 *
 * The search API of its own website, which athena.eslite.com/robots.txt allows (`Allow: /api/`):
 * GET https://athena.eslite.com/api/v2/search?q=<isbn>. An e-book names the ISBN of the printed one in
 * `isbn` and its own in `ean`.
 */
import type { NormalizedRecord } from '../types'
import type { RateLimitPolicy } from '../config'
import { safeUrl } from '../url'
import { cleanList, cleanText, normalizeDate, trailingVolume } from '../discovery/text'
import { parseJson, ProviderError, safeFetch } from './fetcher'
import type { MetadataProvider, ProviderContext } from './types'

const HOSTS = ['athena.eslite.com']
const COVER_HOSTS = ['s.eslite.com']

export interface EsliteHit {
  name?: string
  isbn?: string
  ean?: string
  is_ebook?: boolean
  sub_title?: string
  original_name?: string
  author?: string[]
  translator?: string
  illustrator?: string
  manufacturer?: string[]
  /** 11/17/2022 00:00:00 */
  manufacturer_date?: string
  description?: string
  mprice?: string
  product_photo_url?: string
  url?: string
}

const people = (text: string | undefined) => cleanList(text?.split(/\s*[,，、;；/]\s*/))

export function normalizeEslite(hits: EsliteHit[], isbn13: string): NormalizedRecord | null {
  const hit =
    hits.find(({ ean }) => ean === isbn13) ??
    hits.find(({ isbn, is_ebook }) => isbn === isbn13 && !is_ebook)
  const title = cleanText(hit?.name)?.replace(/\s*[(（]電子書[)）]$/, '')
  if (!hit || !title) return null
  const authors = cleanList(hit.author)
  const [, month, day, year] = hit.manufacturer_date?.match(/^(\d{2})\/(\d{2})\/(\d{4})/) ?? []
  return {
    providerId: 'eslite',
    providerName: 'eslite',
    providerUrl: safeUrl(hit.url, ['www.eslite.com']),
    isbn13,
    isbns: [isbn13],
    title,
    subtitle: cleanText(hit.sub_title),
    originalTitle: cleanText(hit.original_name),
    volumeNumber: trailingVolume(title),
    authors,
    translators: people(hit.translator),
    // For manga the author is there again.
    illustrators: cleanList(people(hit.illustrator)?.filter((name) => !authors?.includes(name))),
    publisher: cleanText(hit.manufacturer?.[0]),
    publicationDate: year && normalizeDate(`${year}-${month}-${day}`),
    format: hit.is_ebook ? 'ebook' : undefined,
    description: cleanText(hit.description),
    coverImageUrl:
      hit.product_photo_url && safeUrl(`https://s.eslite.com${hit.product_photo_url}`, COVER_HOSTS),
    country: 'TW',
    price: Number(hit.mprice) > 0 ? `${hit.mprice} TWD` : undefined,
  }
}

export class EsliteProvider implements MetadataProvider {
  readonly providerId = 'eslite' as const
  readonly providerName = 'eslite'
  readonly region = 'intl' as const
  readonly sourceKind = 'bookstore' as const
  readonly supports = ['isbn'] as const
  readonly verified = true
  readonly allowHosts = HOSTS
  /** Taiwan and Hong Kong */
  readonly isbnPrefixes = ['978957', '978986', '978626', '978962', '978988']

  getRateLimitPolicy(): RateLimitPolicy {
    return { minIntervalMs: 1000, maxPerMinute: 30 }
  }

  async searchByIsbn(isbn13: string, ctx: ProviderContext): Promise<NormalizedRecord[]> {
    const { text } = await safeFetch(
      ctx,
      `https://athena.eslite.com/api/v2/search?q=${isbn13}&size=5&from=0`,
      { allowHosts: HOSTS, headers: { Accept: 'application/json' } },
    )
    const hits = parseJson<{ hits?: { hit?: { fields?: EsliteHit }[] } } | null>(text)?.hits?.hit
    if (!Array.isArray(hits))
      throw new ProviderError('unexpected_response', 'eslite search shape changed')
    const record = normalizeEslite(
      hits.flatMap(({ fields }) => fields ?? []),
      isbn13,
    )
    return record ? [record] : []
  }
}
