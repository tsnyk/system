/**
 * Naiin (naiin.com) — Thai bookstore. VERIFIED live 2026-12-22.
 *
 * robots.txt disallows /search-result and /api/v1 for every bot; product pages are allowed.
 * The owner of this system chose to search anyway, so the search is kept small: only when a
 * person asks, only when the other Thai sources found nothing, spaced out, cached, and stopped
 * at the first refusal (see getRateLimitPolicy and the cooldowns in config.ts). It says who it
 * is and never works around a block; the UI then asks for the book's link instead.
 *
 * 1. GET /search-result?title=<isbn> → anonymous session cookies + <meta name="csrf-token">.
 *    Reused for an hour.
 * 2. POST /api/v1/search-result-ajax1 (form: title, val, type, pageNo, recPerPage) →
 *    { result: [{ ProductID, … }] }, no ISBNs. Without a valid session: 419.
 * 3. GET /product/detail/<id> → JSON-LD ["Product", "Book"] with the ISBN, plus page details.
 */
import type { NormalizedRecord } from '../types'
import type { RateLimitPolicy } from '../config'
import { parseJson, ProviderError, safeFetch, type HttpResponse } from './fetcher'
import { hostAllowed, safeUrl } from '../url'
import {
  cleanList,
  cleanText,
  extractVolume,
  normalizeDate,
  normalizeIsbnList,
} from '../discovery/text'
import type { MetadataProvider, ProviderContext, TitleQuery } from './types'

const SITE = 'https://www.naiin.com'
const HOSTS = ['naiin.com']
const IMG_HOSTS = ['storage.naiin.com']
const HEADERS = {
  'User-Agent': 'BookMetadataDiscovery/0.1 (personal book library; one lookup per user request)',
}
const SESSION_MS = 60 * 60 * 1000
/** product pages opened per search */
const MAX_PAGES = 2

interface NaiinLd {
  '@type'?: string | string[]
  name?: string
  description?: string
  url?: string
  image?: string
  category?: string
  isbn?: string
  gtin13?: string
  author?: { name?: string } | { name?: string }[]
  publisher?: { name?: string }
}

const NAMED: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
}
function decodeEntities(value: string): string {
  return value.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z]+));/gi, (all, dec, hex, name) => {
    if (name) return NAMED[name.toLowerCase()] ?? all
    const code = dec ? Number(dec) : parseInt(hex, 16)
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all
  })
}
const decoded = (value: unknown) =>
  typeof value === 'string' ? cleanText(decodeEntities(value)) : undefined

const metaContent = (html: string, property: string) =>
  decoded(html.match(new RegExp(`<meta property="${property}" content="([^"]*)"`))?.[1])

/** Null when the page is not a book. */
export function normalizeNaiin(html: string, id: string): NormalizedRecord | null {
  let ld: NaiinLd | undefined
  for (const [, json] of html.matchAll(
    /<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g,
  )) {
    try {
      const entry = JSON.parse(json) as NaiinLd | null
      if (entry && [entry['@type']].flat().includes('Book')) ld = entry
    } catch {
      /* not the one we need, or caught below */
    }
  }
  const title = decoded(ld?.name)
  if (!ld || !title) return null

  const authors = cleanList([ld.author].flat().map((author) => decoded(author?.name)))
  const publisher = decoded(ld.publisher?.name)
  const isbns = normalizeIsbnList([ld.isbn, ld.gtin13, metaContent(html, 'book:isbn')])
  const pages = html.match(/จำนวนหน้า<\/label>\s*<p[^>]*>\s*([\d,]+)\s*หน้า/)?.[1]
  const price = metaContent(html, 'og:product:price:amount')
  // Naiin ends every description with "<author> <publisher>".
  let description = decoded(ld.description)
  const suffix = [...(authors ?? []), publisher].filter(Boolean).join(' ')
  if (suffix && description?.endsWith(suffix))
    description = cleanText(description.slice(0, -suffix.length))

  return {
    providerId: 'naiin',
    providerName: 'Naiin',
    providerUrl: `${SITE}/product/detail/${id}`,
    isbn13: isbns[0],
    isbns,
    title,
    volumeNumber: extractVolume(title),
    authors,
    publisher,
    publicationDate: normalizeDate(metaContent(html, 'book:release_date')),
    format: /e-?book/i.test(ld.category ?? '') ? 'ebook' : undefined,
    pageCount: pages ? Number(pages.replaceAll(',', '')) || undefined : undefined,
    description,
    coverImageUrl: safeUrl(ld.image, IMG_HOSTS),
    subjects: cleanList(metaContent(html, 'book:tag')?.split(',')),
    country: 'TH',
    price: price ? `${price} ${metaContent(html, 'og:product:price:currency') ?? 'THB'}` : undefined,
  }
}

interface Session {
  cookie: string
  token: string
  expiresAt: number
}

export class NaiinProvider implements MetadataProvider {
  readonly providerId = 'naiin' as const
  readonly providerName = 'Naiin'
  readonly region = 'th' as const
  readonly sourceKind = 'thai_bookstore' as const
  readonly supports = ['isbn', 'title'] as const
  readonly verified = true
  readonly fallback = true
  readonly allowHosts = HOSTS
  private session: Session | null = null

  getRateLimitPolicy(): RateLimitPolicy {
    return { minIntervalMs: 2000, maxPerMinute: 12 }
  }

  private async openSession(keyword: string, ctx: ProviderContext): Promise<Session> {
    const page = await safeFetch(ctx, `${SITE}/search-result?title=${encodeURIComponent(keyword)}`, {
      allowHosts: HOSTS,
      headers: { ...HEADERS, Accept: 'text/html' },
    })
    const token = page.text.match(/<meta name="csrf-token" content="([^"]+)"/)?.[1]
    const cookie = page.cookies.map((entry) => entry.split(';')[0].trim()).join('; ')
    if (!token || !cookie)
      throw new ProviderError('unexpected_response', 'Naiin search page changed')
    return { token, cookie, expiresAt: Date.now() + SESSION_MS }
  }

  /** Product ids, best match first. */
  private async search(keyword: string, ctx: ProviderContext): Promise<string[]> {
    const ask = async (): Promise<HttpResponse> => {
      if (!this.session || this.session.expiresAt <= Date.now())
        this.session = await this.openSession(keyword, ctx)
      return safeFetch(ctx, `${SITE}/api/v1/search-result-ajax1`, {
        allowHosts: HOSTS,
        passStatuses: [419],
        headers: {
          ...HEADERS,
          Accept: 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          'X-CSRF-TOKEN': this.session.token,
          Cookie: this.session.cookie,
        },
        form: { title: keyword, val: keyword, type: '0', pageNo: '1', recPerPage: '60' },
      })
    }
    const reused = this.session !== null
    let response = await ask()
    if (response.status === 419) {
      this.session = null
      // An old session may have ended early; a new one being refused is a refusal.
      if (reused) response = await ask()
      if (response.status === 419) {
        this.session = null
        throw new ProviderError('access_denied', 'Naiin refused the search', 419)
      }
    }
    const { result } = parseJson<{ result?: { ProductID?: number }[] } | null>(response.text) ?? {}
    if (!Array.isArray(result))
      throw new ProviderError('unexpected_response', 'Naiin search shape changed')
    return result.flatMap(({ ProductID }) =>
      Number.isInteger(ProductID) && ProductID! > 0 ? [String(ProductID)] : [],
    )
  }

  private async products(ids: string[], ctx: ProviderContext): Promise<NormalizedRecord[]> {
    const records: NormalizedRecord[] = []
    for (const id of ids) {
      const page = await safeFetch(ctx, `${SITE}/product/detail/${id}`, {
        allowHosts: HOSTS,
        passStatuses: [404],
        headers: { ...HEADERS, Accept: 'text/html' },
      })
      const record = page.status === 404 ? null : normalizeNaiin(page.text, id)
      if (record) records.push(record)
    }
    return records
  }

  async searchByIsbn(isbn13: string, ctx: ProviderContext): Promise<NormalizedRecord[]> {
    const ids = await this.search(isbn13, ctx)
    const records = await this.products(ids.slice(0, MAX_PAGES), ctx)
    return records.filter((record) => record.isbns.includes(isbn13))
  }

  async searchByTitle(query: TitleQuery, ctx: ProviderContext): Promise<NormalizedRecord[]> {
    const keyword = [query.title, query.volume && `เล่ม ${query.volume}`].filter(Boolean).join(' ')
    return this.products((await this.search(keyword, ctx)).slice(0, MAX_PAGES), ctx)
  }

  linkKey(url: URL): string | null {
    if (!hostAllowed(url.hostname, HOSTS)) return null
    return url.pathname.match(/^\/product\/detail\/(\d{1,12})(?:\/|$)/)?.[1] ?? null
  }

  getByLinkKey(key: string, ctx: ProviderContext): Promise<NormalizedRecord[]> {
    return this.products([key], ctx)
  }
}
