/**
 * PORBASE (porbase.org) — the catalogue of the Portuguese libraries. VERIFIED live 2026-12-24.
 *
 * Its public service without a key: GET https://urn.porbase.org/isbn/mods/xml?id=<isbn> → MODS, the
 * library format of the Library of Congress. Brazilian books (978-85, 978-65) are not in it.
 */
import type { NormalizedRecord } from '../types'
import type { RateLimitPolicy } from '../config'
import { safeUrl } from '../url'
import { catalogueName, cleanList, normalizeIsbnList, toIso6391 } from '../discovery/text'
import { safeFetch } from './fetcher'
import { elements, texts } from './markup'
import type { MetadataProvider, ProviderContext } from './types'

const HOSTS = ['urn.porbase.org']

export function normalizePorbase(xml: string, isbn13: string): NormalizedRecord | null {
  const mods = elements(xml, 'mods')[0]?.body
  if (!mods) return null
  const isbns = normalizeIsbnList(texts(mods, 'identifier'))
  const info = elements(mods, 'titleInfo')[0]?.body ?? ''
  const title = texts(info, 'title')[0]
  if (!title || !isbns.includes(isbn13)) return null

  const people = (wanted: (name: string) => boolean) =>
    cleanList(
      elements(mods, 'name')
        .filter(({ attributes, body }) => attributes.includes('personal') && wanted(body))
        .map(({ body }) => catalogueName(texts(body, 'namePart')[0])),
    )
  const pages = Number(texts(mods, 'extent')[0]?.match(/(\d+)(?:,?\s*\[\d+\])?\s*p\b/)?.[1])
  return {
    providerId: 'porbase',
    providerName: 'PORBASE',
    providerUrl: safeUrl(
      texts(mods, 'identifier').find((text) => text.startsWith('http')),
      ['id.bnportugal.gov.pt'],
    ),
    isbn13,
    isbns,
    title,
    subtitle: texts(info, 'subTitle')[0],
    volumeNumber: texts(info, 'partNumber')[0]?.match(/\d{1,4}/)?.[0],
    authors: people((body) => /<roleTerm[^>]*>creator</.test(body)),
    translators: people((body) => /trad\./.test(body)),
    illustrators: people((body) => /\bil\./.test(body)),
    publisher: texts(mods, 'publisher')[0],
    publicationDate: (texts(mods, 'dateOther')[0] ?? texts(mods, 'dateIssued')[0])?.match(
      /\d{4}/,
    )?.[0],
    edition: texts(mods, 'edition')[0],
    language: toIso6391(texts(elements(mods, 'language')[0]?.body ?? '', 'languageTerm')[0]),
    pageCount: pages > 0 ? pages : undefined,
    country: 'PT',
  }
}

export class PorbaseProvider implements MetadataProvider {
  readonly providerId = 'porbase' as const
  readonly providerName = 'PORBASE'
  readonly region = 'intl' as const
  readonly sourceKind = 'national_library' as const
  readonly supports = ['isbn'] as const
  readonly verified = true
  readonly allowHosts = HOSTS
  readonly isbnPrefixes = ['978972', '978989']

  getRateLimitPolicy(): RateLimitPolicy {
    return { minIntervalMs: 1000, maxPerMinute: 30 }
  }

  async searchByIsbn(isbn13: string, ctx: ProviderContext): Promise<NormalizedRecord[]> {
    const { status, text } = await safeFetch(
      ctx,
      `https://urn.porbase.org/isbn/mods/xml?id=${isbn13}`,
      { allowHosts: HOSTS, passStatuses: [404] },
    )
    const record = status === 404 ? null : normalizePorbase(text, isbn13)
    return record ? [record] : []
  }
}
