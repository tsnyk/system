/**
 * Open Library — international. VERIFIED live 2026-12-11 (ISBN only).
 *
 * robots.txt disallows /api, /search (incl. /search.json), /books/add …; /isbn/ and /books/*.json
 * and /authors/*.json are not disallowed. So: exact ISBN via GET /isbn/<isbn13>.json
 * (302 → /books/OL…M.json, same host), authors via /authors/<id>.json. No title search
 * (search.json is disallowed by robots.txt).
 * Observed: 9780747532699 → Bloomsbury edition; 9784088725093 → ONE PIECE 1 (Shueisha, jpn);
 * Thai ISBNs 9786165756693 / 9786164923898 → 404.
 */
import type { NormalizedRecord } from '../types'
import type { RateLimitPolicy } from '../config'
import { parseJson, ProviderError, safeFetch } from './fetcher'
import { safeUrl } from '../url'
import {
  asIsbn10,
  asIsbn13,
  cleanList,
  cleanText,
  extractVolume,
  normalizeDate,
  normalizeIsbnList,
  toIso6391,
} from '../discovery/text'
import type { MetadataProvider, ProviderContext } from './types'

const BASE = 'https://openlibrary.org'
const HOSTS = ['openlibrary.org']
const IMG_HOSTS = ['covers.openlibrary.org']

export interface OpenLibraryEdition {
  key?: string
  title?: string
  subtitle?: string
  publishers?: string[]
  publish_date?: string
  number_of_pages?: number
  isbn_10?: string[]
  isbn_13?: string[]
  covers?: number[]
  languages?: { key?: string }[]
  series?: string[]
  physical_format?: string
  authors?: { key?: string }[]
  description?: string | { value?: string }
  subjects?: string[]
  edition_name?: string
  translated_from?: { key?: string }[]
  publish_country?: string
}

export function normalizeOpenLibrary(
  ed: OpenLibraryEdition,
  authorNames: string[] = [],
): NormalizedRecord | null {
  const title = cleanText(ed.title)
  if (!title) return null
  const isbns = normalizeIsbnList([...(ed.isbn_13 ?? []), ...(ed.isbn_10 ?? [])])
  const cover = ed.covers?.find((c) => typeof c === 'number' && c > 0)
  const desc = typeof ed.description === 'string' ? ed.description : ed.description?.value
  return {
    providerId: 'open_library',
    providerName: 'Open Library',
    providerUrl: ed.key && /^\/books\/OL\d+M$/.test(ed.key) ? `${BASE}${ed.key}` : undefined,
    isbn13: ed.isbn_13?.map(asIsbn13).find(Boolean),
    isbn10: ed.isbn_10?.map(asIsbn10).find(Boolean),
    isbns,
    title,
    subtitle: cleanText(ed.subtitle),
    series: cleanText(ed.series?.[0]),
    volumeNumber:
      extractVolume(ed.series?.[0]) ?? extractVolume(title) ?? title.match(/\s(\d{1,4})$/)?.[1],
    authors: cleanList(authorNames),
    publisher: cleanText(ed.publishers?.[0]),
    language: toIso6391(ed.languages?.[0]?.key),
    originalLanguage: toIso6391(ed.translated_from?.[0]?.key),
    publicationDate: normalizeDate(ed.publish_date),
    edition: cleanText(ed.edition_name),
    format: cleanText(ed.physical_format)?.toLowerCase(),
    pageCount: typeof ed.number_of_pages === 'number' ? ed.number_of_pages : undefined,
    description: cleanText(desc),
    coverImageUrl: cover
      ? safeUrl(`https://covers.openlibrary.org/b/id/${cover}-L.jpg`, IMG_HOSTS)
      : undefined,
    subjects: cleanList(ed.subjects),
  }
}

export class OpenLibraryProvider implements MetadataProvider {
  readonly providerId = 'open_library' as const
  readonly providerName = 'Open Library'
  readonly region = 'intl' as const
  readonly sourceKind = 'international' as const
  readonly supports = ['isbn'] as const
  readonly verified = true
  readonly allowHosts = HOSTS

  getRateLimitPolicy(): RateLimitPolicy {
    return { minIntervalMs: 1000, maxPerMinute: 60 }
  }

  async searchByIsbn(isbn13: string, ctx: ProviderContext): Promise<NormalizedRecord[]> {
    const res = await safeFetch(ctx, `${BASE}/isbn/${isbn13}.json`, {
      allowHosts: HOSTS,
      passStatuses: [404],
      headers: { Accept: 'application/json' },
    })
    if (res.status === 404) return []
    const ed = parseJson<OpenLibraryEdition>(res.text)
    if (!ed || typeof ed !== 'object' || !ed.title)
      throw new ProviderError('unexpected_response', 'Open Library edition shape changed')
    const names: string[] = []
    for (const a of (ed.authors ?? []).slice(0, 3)) {
      if (!a.key || !/^\/authors\/OL\d+A$/.test(a.key)) continue
      try {
        const r = await safeFetch(ctx, `${BASE}${a.key}.json`, { allowHosts: HOSTS })
        const n = cleanText(parseJson<{ name?: string }>(r.text).name)
        if (n) names.push(n)
      } catch {
        /* author names are optional */
      }
    }
    const rec = normalizeOpenLibrary(ed, names)
    return rec ? [rec] : []
  }
}
