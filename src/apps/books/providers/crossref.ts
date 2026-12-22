/**
 * Crossref — scholarly books only. VERIFIED live 2026-12-11 with 9781789450712 (Wiley monograph
 * "Optimization and Machine Learning"). Trade/manga ISBNs (9780747532699, Thai ISBNs) return 0 hits.
 * api.crossref.org has no robots.txt (404). DEFAULT DISABLED (BOOKS_CROSSREF_ENABLED=true to enable);
 * heuristic: never queried for Thai ISBNs.
 * GET https://api.crossref.org/works?filter=isbn:<isbn>,type:monograph,type:book,type:edited-book,type:reference-book
 */
import type { NormalizedRecord } from '../types'
import { isThaiIsbn } from '../isbn'
import type { RateLimitPolicy } from '../config'
import { parseJson, ProviderError, safeFetch } from './fetcher'
import { safeUrl } from '../url'
import { cleanList, cleanText, normalizeIsbnList, toIso6391 } from '../discovery/text'
import type { MetadataProvider, ProviderContext } from './types'

const HOSTS = ['api.crossref.org']

export interface CrossrefWork {
  type?: string
  title?: string[]
  subtitle?: string[]
  ISBN?: string[]
  'isbn-type'?: { value?: string; type?: string }[]
  publisher?: string
  author?: { given?: string; family?: string; name?: string }[]
  editor?: { given?: string; family?: string; name?: string }[]
  issued?: { 'date-parts'?: number[][] }
  URL?: string
  language?: string
  DOI?: string
}

const person = (p: { given?: string; family?: string; name?: string }) =>
  p.name ?? [p.given, p.family].filter(Boolean).join(' ')

export function normalizeCrossref(w: CrossrefWork): NormalizedRecord | null {
  const title = cleanText(w.title?.[0])
  if (!title) return null
  const isbns = normalizeIsbnList(w.ISBN ?? [])
  const print = normalizeIsbnList(
    (w['isbn-type'] ?? []).filter((t) => t.type === 'print').map((t) => t.value),
  )[0]
  const dp = w.issued?.['date-parts']?.[0]
  return {
    providerId: 'crossref',
    providerName: 'Crossref',
    providerUrl: safeUrl(w.URL, ['doi.org']),
    isbn13: print ?? isbns[0],
    isbns,
    title,
    subtitle: cleanText(w.subtitle?.[0]),
    authors: cleanList((w.author ?? w.editor ?? []).map(person)),
    publisher: cleanText(w.publisher),
    language: toIso6391(w.language),
    publicationDate: dp?.length
      ? dp.map((n, i) => (i === 0 ? String(n) : String(n).padStart(2, '0'))).join('-')
      : undefined,
    format: w.type,
  }
}

export class CrossrefProvider implements MetadataProvider {
  readonly providerId = 'crossref' as const
  readonly providerName = 'Crossref'
  readonly region = 'intl' as const
  readonly sourceKind = 'international' as const
  readonly supports = ['isbn'] as const
  readonly verified = true
  readonly allowHosts = HOSTS
  constructor(private readonly mailto?: string) {}

  appliesTo(isbn13: string) {
    return !isThaiIsbn(isbn13)
  }

  getRateLimitPolicy(): RateLimitPolicy {
    return { minIntervalMs: 500, maxPerMinute: 30 }
  }

  async searchByIsbn(isbn13: string, ctx: ProviderContext): Promise<NormalizedRecord[]> {
    const u = new URL('https://api.crossref.org/works')
    u.searchParams.set(
      'filter',
      `isbn:${isbn13},type:monograph,type:book,type:edited-book,type:reference-book`,
    )
    u.searchParams.set('rows', '5')
    if (this.mailto) u.searchParams.set('mailto', this.mailto)
    const res = await safeFetch(ctx, u.toString(), {
      allowHosts: HOSTS,
      headers: { Accept: 'application/json' },
    })
    const j = parseJson<{ message?: { items?: CrossrefWork[] } }>(res.text)
    if (!Array.isArray(j?.message?.items))
      throw new ProviderError('unexpected_response', 'Crossref shape changed')
    return j.message.items.map(normalizeCrossref).filter((r): r is NormalizedRecord => !!r)
  }
}
