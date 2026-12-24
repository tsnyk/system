/**
 * Phoenix Next (phoenixnext.com), also Magenta and Lily House — Thai publisher of manga and light
 * novels. VERIFIED live 2026-12-24.
 *
 * robots.txt: the group for all bots is `Allow: /` with `Crawl-delay: 60`; the lines that disallow the
 * search belong to GoogleBot's group. A lookup is not a crawl: it opens two pages because a person
 * asked for one book, so it does not wait a minute between them. It is kept small instead: few lookups
 * per minute, cached, and stopped at the first refusal.
 *
 * 1. GET /catalogsearch/result/?q=<isbn or title> → a "products-grid" with the hits. Without hits there
 *    is none, only a slider with other books.
 * 2. GET /<sku>.html → title, "Barcode" (the ISBN), date, price and description. No author, and no
 *    publisher: it does not say which of the three names a book is published under.
 */
import type { NormalizedRecord } from '../types'
import type { RateLimitPolicy } from '../config'
import { isbnPrefixesOf } from '../language'
import { hostAllowed, safeUrl } from '../url'
import { cleanText, extractVolume, normalizeIsbnList } from '../discovery/text'
import { ProviderError, safeFetch } from './fetcher'
import { textOf } from './markup'
import type { MetadataProvider, ProviderContext, TitleQuery } from './types'

const SITE = 'https://www.phoenixnext.com'
const HOSTS = ['phoenixnext.com']
const HEADERS = {
  'User-Agent': 'BookMetadataDiscovery/0.1 (personal book library; one lookup per user request)',
  Accept: 'text/html',
}
/** hits of a title search that are shown */
const MAX_HITS = 10
/** product pages opened per ISBN */
const MAX_PAGES = 2
const PAGE = /^\/([a-z0-9][a-z0-9_-]{2,60})\.html$/i

const base = {
  providerId: 'phoenix_next',
  providerName: 'Phoenix Next',
  language: 'th',
  country: 'TH',
} as const

/** "(มังงะ) ELDEN RING เล่ม 10" → kind of book and name. */
function splitTitle(text: string | undefined): { title?: string; genres?: string[] } {
  const [, kind, name] = text?.match(/^\(([^()]{2,30})\)\s*(\S.*)$/) ?? []
  return name ? { title: name, genres: [kind.trim()] } : { title: text }
}

const attribute = (html: string, name: string) =>
  textOf(html.match(new RegExp(`data-th="${name}"[^>]*>([^<]*)<`))?.[1])

const priceOf = (amount: string | undefined) =>
  amount && Number(amount) > 0 ? `${Number(amount)} THB` : undefined

/** Null when the page is not a book: they sell figures and posters too. */
export function normalizePhoenixNext(html: string, slug: string): NormalizedRecord | null {
  const { title, genres } = splitTitle(textOf(html.match(/<h1[\s\S]*?<\/h1>/)?.[0]))
  const isbns = normalizeIsbnList([attribute(html, 'Barcode')])
  if (!title || isbns.length === 0) return null

  const [, day, month, year] =
    html.match(/วันวางจำหน่าย\s*<\/span>\s*<span>\s*:\s*(\d{1,2})-(\d{1,2})-(\d{4})/) ?? []
  const about = html.match(
    /<section id="description"[\s\S]*?<div class="prose">([\s\S]*?)<\/section>/,
  )
  // The first line repeats the title, with the original one behind it: “… เล่ม 10” (ELDEN RING … Vol.10)
  const text = textOf(about?.[1]) ?? ''
  const [heading, original] =
    text.match(/^รายละเอียด[^“”]{0,40}“[^”]*”\s*(?:\(([^()]*(?:\([^()]*\)[^()]*)*)\))?/) ?? []
  const description = cleanText(
    text.slice(heading?.length ?? 0).replace(/^[\s.…]*(?:เรื่องย่อ)?[\s.…:]*/, ''),
  )
  return {
    ...base,
    providerUrl: `${SITE}/${slug}.html`,
    isbn13: isbns[0],
    isbns,
    title,
    originalTitle: cleanText(original),
    volumeNumber: extractVolume(title),
    genres,
    publicationDate: year && [year, month.padStart(2, '0'), day.padStart(2, '0')].join('-'),
    description,
    coverImageUrl: safeUrl(html.match(/<img src="([^"]+)"[^>]*itemprop="image"/)?.[1], HOSTS),
    price: priceOf(html.match(/<meta property="product:price:amount" content="([\d.]+)"/)?.[1]),
  }
}

interface Hit {
  slug: string
  record: NormalizedRecord
}

export function parsePhoenixNextSearch(html: string): Hit[] {
  const grid = html.split('products-grid')[1]
  if (grid === undefined) return []
  return grid
    .split('product-item product_addtocart_form')
    .slice(1)
    .flatMap((item): Hit[] => {
      const [, href, name] =
        item.match(/<a\s+class="product-item-link[^"]*"\s+href="([^"]+)"[^>]*>([^<]*)</) ?? []
      const slug = href && new URL(href, SITE).pathname.match(PAGE)?.[1]
      const { title, genres } = splitTitle(textOf(name))
      if (!slug || !title) return []
      // The link to read a sample carries the ISBN.
      const isbns = normalizeIsbnList([item.match(/[?&]isbnet=(\d{13})/)?.[1]])
      return [
        {
          slug,
          record: {
            ...base,
            providerUrl: `${SITE}/${slug}.html`,
            isbn13: isbns[0],
            isbns,
            title,
            genres,
            volumeNumber: extractVolume(title),
            coverImageUrl: safeUrl(item.match(/<img[^>]*\ssrc="([^"]+)"/)?.[1], HOSTS),
            price: priceOf(item.match(/data-price-amount="([\d.]+)"/)?.[1]),
          },
        },
      ]
    })
}

export class PhoenixNextProvider implements MetadataProvider {
  readonly providerId = base.providerId
  readonly providerName = base.providerName
  readonly region = 'th' as const
  readonly sourceKind = 'publisher' as const
  readonly supports = ['isbn', 'title'] as const
  readonly verified = true
  readonly allowHosts = HOSTS
  readonly isbnPrefixes = isbnPrefixesOf('th')

  getRateLimitPolicy(): RateLimitPolicy {
    return { minIntervalMs: 2000, maxPerMinute: 10 }
  }

  private async search(keyword: string, ctx: ProviderContext): Promise<Hit[]> {
    const { text } = await safeFetch(
      ctx,
      `${SITE}/catalogsearch/result/?q=${encodeURIComponent(keyword)}`,
      { allowHosts: HOSTS, headers: HEADERS },
    )
    if (!text.includes('</html>'))
      throw new ProviderError('unexpected_response', 'Phoenix Next search page changed')
    return parsePhoenixNextSearch(text)
  }

  private async product(slug: string, ctx: ProviderContext): Promise<NormalizedRecord | null> {
    const page = await safeFetch(ctx, `${SITE}/${slug}.html`, {
      allowHosts: HOSTS,
      passStatuses: [404],
      headers: HEADERS,
    })
    return page.status === 404 ? null : normalizePhoenixNext(page.text, slug)
  }

  async searchByIsbn(isbn13: string, ctx: ProviderContext): Promise<NormalizedRecord[]> {
    const hits = await this.search(isbn13, ctx)
    for (const { slug } of hits.slice(0, MAX_PAGES)) {
      const record = await this.product(slug, ctx)
      if (record?.isbns.includes(isbn13)) return [record]
    }
    return []
  }

  async searchByTitle(query: TitleQuery, ctx: ProviderContext): Promise<NormalizedRecord[]> {
    const keyword = [query.title, query.volume && `เล่ม ${query.volume}`].filter(Boolean).join(' ')
    return (await this.search(keyword, ctx)).slice(0, MAX_HITS).map(({ record }) => record)
  }

  linkKey(url: URL): string | null {
    if (!hostAllowed(url.hostname, HOSTS)) return null
    return url.pathname.match(PAGE)?.[1] ?? null
  }

  async getByLinkKey(key: string, ctx: ProviderContext): Promise<NormalizedRecord[]> {
    const record = await this.product(key, ctx)
    return record ? [record] : []
  }
}
