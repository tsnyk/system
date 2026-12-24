/**
 * Douban Books (book.douban.com) — books from mainland China. VERIFIED live 2026-12-24.
 *
 * robots.txt of book.douban.com: none (404); that of www.douban.com does not name /isbn/ or /subject/.
 * One request per lookup: GET /isbn/<isbn>/ → 302 to the book's page, or 404. Its images are refused
 * outside of Douban, so there is no cover.
 */
import type { NormalizedRecord } from '../types'
import type { RateLimitPolicy } from '../config'
import { safeUrl } from '../url'
import {
  cleanList,
  cleanText,
  normalizeDate,
  normalizeIsbnList,
  trailingVolume,
} from '../discovery/text'
import { ProviderError, safeFetch } from './fetcher'
import { textOf } from './markup'
import type { MetadataProvider, ProviderContext } from './types'

const HOSTS = ['book.douban.com']

export function normalizeDouban(html: string, url: string): NormalizedRecord | null {
  const title = textOf(html.match(/<meta property="og:title" content="([^"]*)"/)?.[1])
  const info = html.match(/<div id="info"[^>]*>([\s\S]*?)<\/div>/)?.[1]
  if (!title || !info) return null
  /** `<span class="pl">出版社:</span> <a>…</a><br/>` */
  const field = (label: string) =>
    textOf(info.match(new RegExp(`class="pl">\\s*${label}\\s*:?</span>\\s*:?([\\s\\S]*?)<br`))?.[1])
  const names = (label: string) =>
    cleanList(
      field(label)
        ?.split(/\s*\/\s*/)
        // The country of a foreign author: "[哥伦比亚] 加西亚·马尔克斯"
        .map((name) => name.replace(/^\s*[[［(（【〔][^\]］)）】〕]*[\]］)）】〕]\s*/, '')),
    )
  const isbns = normalizeIsbnList([field('ISBN')])
  const pages = Number(field('页数')?.match(/\d+/)?.[0])
  const price = field('定价')?.match(/^(?:CNY|RMB|¥|￥)?\s*(\d+(?:\.\d+)?)\s*(?:元)?$/i)?.[1]
  const binding = field('装帧')
  return {
    providerId: 'douban',
    providerName: 'Douban',
    providerUrl: safeUrl(url, HOSTS),
    isbn13: isbns[0],
    isbns,
    title,
    subtitle: field('副标题'),
    originalTitle: field('原作名'),
    volumeNumber: trailingVolume(title),
    authors: names('作者'),
    translators: names('译者'),
    publisher: field('出版社'),
    publicationDate: normalizeDate(field('出版时间') ?? field('出版年')),
    format: binding?.includes('精装')
      ? 'hardcover'
      : binding?.includes('平装')
        ? 'paperback'
        : undefined,
    pageCount: pages > 0 ? pages : undefined,
    description: cleanText(
      textOf(
        (html.match(/<span class="all hidden">([\s\S]*?)<\/span>/) ??
          html.match(/<div class="intro">([\s\S]*?)<\/div>/))?.[1],
      ),
    ),
    country: 'CN',
    price: price && `${price} CNY`,
  }
}

export class DoubanProvider implements MetadataProvider {
  readonly providerId = 'douban' as const
  readonly providerName = 'Douban'
  readonly region = 'intl' as const
  readonly sourceKind = 'bookstore' as const
  readonly supports = ['isbn'] as const
  readonly verified = true
  readonly allowHosts = HOSTS
  readonly isbnPrefixes = ['9787']

  getRateLimitPolicy(): RateLimitPolicy {
    return { minIntervalMs: 5000, maxPerMinute: 10 }
  }

  async searchByIsbn(isbn13: string, ctx: ProviderContext): Promise<NormalizedRecord[]> {
    const page = await safeFetch(ctx, `https://book.douban.com/isbn/${isbn13}/`, {
      allowHosts: HOSTS,
      passStatuses: [404],
      headers: { Accept: 'text/html' },
    })
    if (page.status === 404) return []
    const record = normalizeDouban(page.text, page.url)
    if (!record) throw new ProviderError('unexpected_response', 'Douban page changed')
    return record.isbns.includes(isbn13) ? [record] : []
  }
}
