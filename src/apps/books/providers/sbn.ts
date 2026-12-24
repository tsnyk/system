/**
 * OPAC SBN (opac.sbn.it) — the catalogue of the Italian libraries. VERIFIED live 2026-12-24.
 *
 * The public JSON service of its app, without a key; robots.txt disallows nothing:
 * GET /opacmobilegw/search.json?isbn=<isbn>. Titles look like
 * "[1]: Harry Potter e la pietra filosofale / J.K. Rowling ; illustrazioni di …".
 */
import type { NormalizedRecord } from '../types'
import type { RateLimitPolicy } from '../config'
import { isbnPrefixesOf } from '../language'
import { catalogueName, cleanList, cleanText, normalizeIsbnList } from '../discovery/text'
import { parseJson, ProviderError, safeFetch } from './fetcher'
import type { MetadataProvider, ProviderContext } from './types'

const HOSTS = ['opac.sbn.it']

export interface SbnBrief {
  codiceIdentificativo?: string
  isbn?: string
  autorePrincipale?: string
  titolo?: string
  /** "Milano : Salani, 2023" */
  pubblicazione?: string
}

export function normalizeSbn(found: SbnBrief[], isbn13: string): NormalizedRecord | null {
  const brief = found.find(({ isbn }) => normalizeIsbnList([isbn]).includes(isbn13))
  const [name, makers = ''] = cleanText(brief?.titolo)?.split(/\s+\/\s+/) ?? []
  const [, volumeNumber, rest] = name?.match(/^\[?(\d{1,4})\]?\s*:\s*(.+)$/) ?? []
  const title = rest ?? name
  if (!brief || !title) return null
  const [, publisher, year] = brief.pubblicazione?.match(/:\s*(.+?),\s*[^,\d]*(\d{4})/) ?? []
  const translator = makers.match(/traduzione\s+(?:\S+\s+)?di\s+([^;]+)/i)?.[1]
  // "IT\ICCU\TO0\2125241" → ITICCUTO02125241
  const id = brief.codiceIdentificativo?.replaceAll('\\', '')
  return {
    providerId: 'sbn',
    providerName: 'OPAC SBN',
    providerUrl: id && /^\w+$/.test(id) ? `https://opac.sbn.it/bid/${id}` : undefined,
    isbn13,
    isbns: [isbn13],
    title,
    volumeNumber,
    authors: cleanList(catalogueName(brief.autorePrincipale)),
    translators: cleanList(translator?.split(/\s*,\s*|\s+e\s+/)),
    publisher,
    publicationDate: year,
    country: 'IT',
  }
}

export class SbnProvider implements MetadataProvider {
  readonly providerId = 'sbn' as const
  readonly providerName = 'OPAC SBN'
  readonly region = 'intl' as const
  readonly sourceKind = 'national_library' as const
  readonly supports = ['isbn'] as const
  readonly verified = true
  readonly allowHosts = HOSTS
  readonly isbnPrefixes = isbnPrefixesOf('it')

  getRateLimitPolicy(): RateLimitPolicy {
    return { minIntervalMs: 1000, maxPerMinute: 30 }
  }

  async searchByIsbn(isbn13: string, ctx: ProviderContext): Promise<NormalizedRecord[]> {
    const { text } = await safeFetch(
      ctx,
      `https://opac.sbn.it/opacmobilegw/search.json?isbn=${isbn13}`,
      { allowHosts: HOSTS, headers: { Accept: 'application/json' } },
    )
    const answer = parseJson<{ numFound?: number; briefRecords?: SbnBrief[] } | null>(text)
    if (typeof answer?.numFound !== 'number')
      throw new ProviderError('unexpected_response', 'SBN answer changed')
    const record = normalizeSbn(answer.briefRecords ?? [], isbn13)
    return record ? [record] : []
  }
}
