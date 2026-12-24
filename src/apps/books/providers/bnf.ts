/**
 * Bibliothèque nationale de France (catalogue.bnf.fr) — French books. VERIFIED live 2026-12-24.
 *
 * Its public SRU service, without a key; robots.txt disallows only /Connecter and asks for 5 seconds
 * between requests. Dublin Core: "One piece. 1, À l'aube… / Eiichirô Oda ; traduit par …".
 */
import type { NormalizedRecord } from '../types'
import type { RateLimitPolicy } from '../config'
import { isbnPrefixesOf } from '../language'
import { safeUrl } from '../url'
import { catalogueName, cleanList, normalizeIsbnList, toIso6391 } from '../discovery/text'
import { ProviderError, safeFetch } from './fetcher'
import { elements, texts } from './markup'
import type { MetadataProvider, ProviderContext } from './types'

const HOSTS = ['catalogue.bnf.fr']

export function normalizeBnf(xml: string, isbn13: string): NormalizedRecord | null {
  for (const { body } of elements(xml, 'recordData')) {
    const identifiers = texts(body, 'identifier')
    const isbns = normalizeIsbnList(identifiers)
    const name = texts(body, 'title')[0]?.split(/\s+\/\s+/)[0]
    if (!name || !isbns.includes(isbn13)) continue
    const [, series, volumeNumber, subtitle] =
      name.match(/^(.+?)\.\s*(\d{1,4})(?:\s*,\s*(.+))?$/) ?? []
    /** "Ménard, Jean-François (1948-....). Traducteur" */
    const people = (element: string, role?: RegExp) =>
      cleanList(
        texts(body, element)
          .filter((text) => !role || role.test(text))
          .map((text) => catalogueName(text.replace(/\.\s+[^.]*$/, ''))),
      )
    const pages = Number(texts(body, 'format')[0]?.match(/(\d+)\s*p\b/)?.[1])
    return {
      providerId: 'bnf',
      providerName: 'National Library of France',
      providerUrl: safeUrl(
        identifiers.find((text) => text.includes('/ark:/')),
        HOSTS,
      ),
      isbn13,
      isbns,
      title: series ? `${series} ${volumeNumber}` : name,
      subtitle,
      series,
      volumeNumber,
      authors: people('creator'),
      translators: people('contributor', /Traduct/),
      illustrators: people('contributor', /Illustrat/),
      // "Gallimard jeunesse (Paris)"
      publisher: texts(body, 'publisher')[0]?.replace(/\s*\([^()]*\)$/, ''),
      publicationDate: texts(body, 'date')[0]?.match(/\d{4}/)?.[0],
      language: toIso6391(texts(body, 'language')[0]),
      pageCount: pages > 0 ? pages : undefined,
      country: 'FR',
    }
  }
  return null
}

export class BnfProvider implements MetadataProvider {
  readonly providerId = 'bnf' as const
  readonly providerName = 'National Library of France'
  readonly region = 'intl' as const
  readonly sourceKind = 'national_library' as const
  readonly supports = ['isbn'] as const
  readonly verified = true
  readonly allowHosts = HOSTS
  readonly isbnPrefixes = isbnPrefixesOf('fr')

  getRateLimitPolicy(): RateLimitPolicy {
    return { minIntervalMs: 5000, maxPerMinute: 12 }
  }

  async searchByIsbn(isbn13: string, ctx: ProviderContext): Promise<NormalizedRecord[]> {
    const { text } = await safeFetch(
      ctx,
      `https://catalogue.bnf.fr/api/SRU?version=1.2&operation=searchRetrieve&query=bib.isbn%20adj%20%22${isbn13}%22&recordSchema=dublincore&maximumRecords=3`,
      { allowHosts: HOSTS },
    )
    if (!text.includes('searchRetrieveResponse'))
      throw new ProviderError('unexpected_response', 'BnF answer changed')
    const record = normalizeBnf(text, isbn13)
    return record ? [record] : []
  }
}
