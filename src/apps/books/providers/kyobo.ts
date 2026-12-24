/**
 * Kyobo Book Centre (kyobobook.co.kr) — Korean bookstore. VERIFIED live 2026-12-24.
 *
 * robots.txt of search.kyobobook.co.kr: `Allow: /` but for /api/. One request per lookup:
 * GET https://search.kyobobook.co.kr/search?keyword=<isbn> → a list whose items carry the ISBN in
 * `data-bid`. Product pages answer other programs with an empty page, so they are not opened.
 */
import type { NormalizedRecord } from '../types'
import type { RateLimitPolicy } from '../config'
import { isbnPrefixesOf } from '../language'
import { trailingVolume } from '../discovery/text'
import { ProviderError, safeFetch } from './fetcher'
import { textOf } from './markup'
import type { MetadataProvider, ProviderContext } from './types'

const HOSTS = ['search.kyobobook.co.kr']

/** Names are followed by what the person did: 저자(글) wrote, 번역 translated, 그림 drew. */
function people(html: string) {
  const roles = {
    authors: [] as string[],
    translators: [] as string[],
    illustrators: [] as string[],
  }
  let waiting: string[] = []
  const parts = html.matchAll(
    /<a[^>]*class="author[^"]*"[^>]*>([\s\S]*?)<\/a>|<span class="type">([\s\S]*?)<\/span>/g,
  )
  const add = (role = '') => {
    const list = /번역|옮긴/.test(role)
      ? 'translators'
      : /^그림/.test(role)
        ? 'illustrators'
        : 'authors'
    roles[list].push(...waiting)
    waiting = []
  }
  for (const [, name, role] of parts) {
    if (role !== undefined) add(textOf(role))
    else waiting.push(...[textOf(name) ?? []].flat())
  }
  add()
  const filled = (list: string[]) => (list.length > 0 ? [...new Set(list)] : undefined)
  return {
    authors: filled(roles.authors),
    translators: filled(roles.translators),
    illustrators: filled(roles.illustrators),
  }
}

export function normalizeKyobo(html: string, isbn13: string): NormalizedRecord | null {
  const item = html
    .split('<li class="prod_item">')
    .slice(1)
    .find((part) => part.match(/data-bid="(\d+)"/)?.[1] === isbn13)
  const title = textOf(item?.match(/<span id="cmdtName_[^"]*">([\s\S]*?)<\/span>/)?.[1])
  if (!item || !title) return null

  const id = item.match(/data-pid="(S\d+)"/)?.[1]
  const credits = item.split('prod_author_info')[1]?.split('prod_publish')[0] ?? ''
  const [, publisher, year, month, day] =
    item.match(
      /class="prod_publish">\s*<a[^>]*>([^<]*)<[\s\S]*?class="date">\s*(\d{4})년(?:\s*(\d{1,2})월)?(?:\s*(\d{1,2})일)?/,
    ) ?? []
  const price = item.match(/class="price_normal">[\s\S]*?<s class="val">([\d,]+)원/)?.[1]
  return {
    providerId: 'kyobo',
    providerName: 'Kyobo',
    providerUrl: id && `https://product.kyobobook.co.kr/detail/${id}`,
    isbn13,
    isbns: [isbn13],
    title,
    volumeNumber: trailingVolume(title),
    ...people(credits),
    publisher: textOf(publisher),
    publicationDate:
      year && [year, ...[month, day].filter(Boolean).map((n) => n.padStart(2, '0'))].join('-'),
    coverImageUrl: `https://contents.kyobobook.co.kr/sih/fit-in/458x0/pdt/${isbn13}.jpg`,
    country: 'KR',
    price: price && `${price.replaceAll(',', '')} KRW`,
  }
}

export class KyoboProvider implements MetadataProvider {
  readonly providerId = 'kyobo' as const
  readonly providerName = 'Kyobo'
  readonly region = 'intl' as const
  readonly sourceKind = 'bookstore' as const
  readonly supports = ['isbn'] as const
  readonly verified = true
  readonly allowHosts = HOSTS
  readonly isbnPrefixes = isbnPrefixesOf('ko')

  getRateLimitPolicy(): RateLimitPolicy {
    return { minIntervalMs: 2000, maxPerMinute: 12 }
  }

  async searchByIsbn(isbn13: string, ctx: ProviderContext): Promise<NormalizedRecord[]> {
    const { text } = await safeFetch(
      ctx,
      `https://search.kyobobook.co.kr/search?keyword=${isbn13}`,
      { allowHosts: HOSTS, headers: { Accept: 'text/html' } },
    )
    if (!text.includes('</html>'))
      throw new ProviderError('unexpected_response', 'Kyobo search page changed')
    const record = normalizeKyobo(text, isbn13)
    return record ? [record] : []
  }
}
