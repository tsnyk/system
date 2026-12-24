/**
 * openBD (openbd.jp) — Japanese books, from the publishers' own data. VERIFIED live 2026-12-24.
 *
 * A public API without a key: GET https://api.openbd.jp/v1/get?isbn=<isbn> → [record | null], in ONIX
 * plus a short `summary`. Has few of the newest books; `ndl.ts` has those. Its `series` is the imprint
 * ("ジャンプ・コミックス"), which would put unrelated books into one series, so it is left out.
 */
import type { NormalizedRecord } from '../types'
import type { RateLimitPolicy } from '../config'
import { isbnPrefixesOf } from '../language'
import { safeUrl } from '../url'
import {
  catalogueName,
  cleanList,
  cleanText,
  extractVolume,
  normalizeDate,
  normalizeIsbnList,
  trailingVolume,
} from '../discovery/text'
import { parseJson, ProviderError, safeFetch } from './fetcher'
import type { MetadataProvider, ProviderContext } from './types'

const HOSTS = ['api.openbd.jp']
const COVER_HOSTS = ['cover.openbd.jp']

export interface OpenBdRecord {
  onix?: {
    DescriptiveDetail?: {
      TitleDetail?: { TitleElement?: { Subtitle?: { content?: string } } }
      Contributor?: { ContributorRole?: string[]; PersonName?: { content?: string } }[]
      Extent?: { ExtentType?: string; ExtentValue?: string }[]
    }
    CollateralDetail?: { TextContent?: { TextType?: string; Text?: string }[] }
    ProductSupply?: {
      SupplyDetail?: { Price?: { PriceAmount?: string; CurrencyCode?: string }[] }
    }
  }
  summary?: {
    isbn?: string
    title?: string
    volume?: string
    publisher?: string
    /** 202202, 20220218 or 2022-02 */
    pubdate?: string
    cover?: string
  }
}

export function normalizeOpenBd({ onix, summary }: OpenBdRecord): NormalizedRecord | null {
  // "One piece 巻1"
  const title = cleanText(summary?.title)?.replace(/\s*巻\s*(\d+)$/, ' $1')
  const isbns = normalizeIsbnList([summary?.isbn])
  if (!title || isbns.length === 0) return null

  const detail = onix?.DescriptiveDetail
  /** ONIX: A… wrote it, A12 drew it, B06 translated it. Older records name no role. */
  const people = (wanted: (role: string) => boolean) =>
    cleanList(
      (detail?.Contributor ?? [])
        .filter(({ ContributorRole }) => wanted(ContributorRole?.[0] ?? 'A01'))
        .map(({ PersonName }) => catalogueName(PersonName?.content)),
    )
  const text = (type: string) =>
    cleanText(onix?.CollateralDetail?.TextContent?.find(({ TextType }) => TextType === type)?.Text)
  const pages = Number(detail?.Extent?.find(({ ExtentType }) => ExtentType === '11')?.ExtentValue)
  const price = onix?.ProductSupply?.SupplyDetail?.Price?.[0]

  return {
    providerId: 'openbd',
    providerName: 'openBD',
    isbn13: isbns[0],
    isbns,
    title,
    subtitle: cleanText(detail?.TitleDetail?.TitleElement?.Subtitle?.content),
    volumeNumber: trailingVolume(title) ?? extractVolume(`#${summary?.volume ?? ''}`),
    authors: people((role) => role.startsWith('A') && role !== 'A12'),
    translators: people((role) => role === 'B06'),
    illustrators: people((role) => role === 'A12'),
    publisher: cleanText(summary?.publisher),
    publicationDate: normalizeDate(
      summary?.pubdate?.replace(/^(\d{4})(\d{2})(\d{2})?$/, (_, y, m, d) =>
        [y, m, d].filter(Boolean).join('-'),
      ),
    ),
    pageCount: pages > 0 ? pages : undefined,
    description: text('03') ?? text('02'),
    coverImageUrl: safeUrl(summary?.cover, COVER_HOSTS),
    country: 'JP',
    price:
      Number(price?.PriceAmount) > 0
        ? `${price!.PriceAmount} ${price!.CurrencyCode ?? 'JPY'}`
        : undefined,
  }
}

export class OpenBdProvider implements MetadataProvider {
  readonly providerId = 'openbd' as const
  readonly providerName = 'openBD'
  readonly region = 'intl' as const
  readonly sourceKind = 'bookstore' as const
  readonly supports = ['isbn'] as const
  readonly verified = true
  readonly allowHosts = HOSTS
  readonly isbnPrefixes = isbnPrefixesOf('ja')

  getRateLimitPolicy(): RateLimitPolicy {
    return { minIntervalMs: 1000, maxPerMinute: 30 }
  }

  async searchByIsbn(isbn13: string, ctx: ProviderContext): Promise<NormalizedRecord[]> {
    const { text } = await safeFetch(ctx, `https://api.openbd.jp/v1/get?isbn=${isbn13}`, {
      allowHosts: HOSTS,
      headers: { Accept: 'application/json' },
    })
    const found = parseJson<(OpenBdRecord | null)[] | null>(text)
    if (!Array.isArray(found))
      throw new ProviderError('unexpected_response', 'openBD answer changed')
    return found.flatMap((record) => (record && normalizeOpenBd(record)) ?? [])
  }
}
