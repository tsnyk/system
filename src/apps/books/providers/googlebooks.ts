/**
 * Google Books API — international. NOT VERIFIED: every keyless request from the dev machine on
 * 2026-12-11 returned HTTP 429 RESOURCE_EXHAUSTED (shared anonymous quota). Implemented against the
 * documented v1 volumes schema; enabled only when BOOKS_GOOGLE_API_KEY is set. The key is sent as a query param and never logged.
 */
import type { NormalizedRecord } from '../types'
import type { RateLimitPolicy } from '../config'
import { parseJson, ProviderError, safeFetch } from './fetcher'
import { safeUrl } from '../url'
import {
  cleanList,
  cleanText,
  extractVolume,
  normalizeDate,
  normalizeIsbnList,
  toIso6391,
} from '../discovery/text'
import type { MetadataProvider, ProviderContext, TitleQuery } from './types'

const HOSTS = ['www.googleapis.com']
const IMG_HOSTS = ['books.google.com', 'books.googleusercontent.com']

export interface GoogleVolume {
  id?: string
  volumeInfo?: {
    title?: string
    subtitle?: string
    authors?: string[]
    publisher?: string
    publishedDate?: string
    description?: string
    industryIdentifiers?: { type?: string; identifier?: string }[]
    pageCount?: number
    categories?: string[]
    language?: string
    imageLinks?: { thumbnail?: string; smallThumbnail?: string }
    canonicalVolumeLink?: string
    infoLink?: string
  }
}

export function normalizeGoogle(v: GoogleVolume): NormalizedRecord | null {
  const i = v.volumeInfo
  const title = cleanText(i?.title)
  if (!i || !title) return null
  const ids = i.industryIdentifiers ?? []
  const isbn13 = normalizeIsbnList(
    ids.filter((x) => x.type === 'ISBN_13').map((x) => x.identifier),
  )[0]
  const isbn10 = ids.find((x) => x.type === 'ISBN_10')?.identifier
  const cover = i.imageLinks?.thumbnail ?? i.imageLinks?.smallThumbnail
  return {
    providerId: 'google_books',
    providerName: 'Google Books',
    providerUrl: safeUrl(i.canonicalVolumeLink ?? i.infoLink, [
      'books.google.com',
      'play.google.com',
    ]),
    isbn13,
    isbn10: isbn10 && /^\d{9}[\dX]$/.test(isbn10) ? isbn10 : undefined,
    isbns: normalizeIsbnList(ids.map((x) => x.identifier)),
    title,
    subtitle: cleanText(i.subtitle),
    volumeNumber: extractVolume(title),
    authors: cleanList(i.authors),
    publisher: cleanText(i.publisher),
    language: toIso6391(i.language),
    publicationDate: normalizeDate(i.publishedDate),
    pageCount: typeof i.pageCount === 'number' && i.pageCount > 0 ? i.pageCount : undefined,
    description: cleanText(i.description),
    coverImageUrl: safeUrl(cover?.replace(/^http:/, 'https:'), IMG_HOSTS),
    genres: cleanList(i.categories),
  }
}

export class GoogleBooksProvider implements MetadataProvider {
  readonly providerId = 'google_books' as const
  readonly providerName = 'Google Books'
  readonly region = 'intl' as const
  readonly sourceKind = 'international' as const
  readonly supports = ['isbn', 'title'] as const
  readonly verified = false
  readonly allowHosts = HOSTS
  constructor(private readonly apiKey?: string) {}

  getRateLimitPolicy(): RateLimitPolicy {
    return { minIntervalMs: 500, maxPerMinute: 60 }
  }

  private async query(q: string, ctx: ProviderContext): Promise<NormalizedRecord[]> {
    const u = new URL('https://www.googleapis.com/books/v1/volumes')
    u.searchParams.set('q', q)
    u.searchParams.set('maxResults', '10')
    if (this.apiKey) u.searchParams.set('key', this.apiKey)
    const res = await safeFetch(ctx, u.toString(), {
      allowHosts: HOSTS,
      headers: { Accept: 'application/json' },
    })
    const j = parseJson<{ totalItems?: number; items?: GoogleVolume[] }>(res.text)
    if (typeof j?.totalItems !== 'number')
      throw new ProviderError('unexpected_response', 'Google Books shape changed')
    return (j.items ?? []).map(normalizeGoogle).filter((r): r is NormalizedRecord => !!r)
  }

  searchByIsbn(isbn13: string, ctx: ProviderContext) {
    return this.query(`isbn:${isbn13}`, ctx)
  }

  searchByTitle(q: TitleQuery, ctx: ProviderContext) {
    const parts = [`intitle:${q.title}`]
    if (q.author) parts.push(`inauthor:${q.author}`)
    if (q.publisher) parts.push(`inpublisher:${q.publisher}`)
    return this.query(parts.join(' '), ctx)
  }
}
