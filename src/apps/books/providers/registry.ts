import type { ProviderId } from '../types'
import type { ProviderConfig } from '../config'
import { CrossrefProvider } from './crossref'
import { GoogleBooksProvider } from './googlebooks'
import { OpenLibraryProvider } from './openlibrary'
import { SeedProvider } from './seed'
import type { MetadataProvider } from './types'

export interface RegisteredProvider {
  provider: MetadataProvider
  enabled: boolean
}

/**
 * Providers investigated but NOT integrable (no adapter). Listed so the UI can show why.
 * Checked 2026-12-11; see docs/books/README.md.
 */
export const NON_INTEGRABLE: {
  providerId: ProviderId
  providerName: string
  region: 'th' | 'intl'
  reason: string
}[] = [
  {
    providerId: 'naiin',
    providerName: 'Naiin',
    region: 'th',
    reason:
      'robots.txt disallows /search-result, /api/v1 and /autocomplete; no permitted ISBN lookup path.',
  },
  {
    providerId: 'nlt',
    providerName: 'National Library of Thailand',
    region: 'th',
    reason:
      'Catalog is Ex Libris Primo; robots.txt disallows /primaws, /discovery/search, /nde/search. Legacy hosts do not resolve or time out.',
  },
  {
    providerId: 'animate_th',
    providerName: 'animate Bangkok',
    region: 'th',
    reason: 'animate-onlineshop.co.th does not resolve (NXDOMAIN).',
  },
  {
    providerId: 'phoenix_next',
    providerName: 'Phoenix Next',
    region: 'th',
    reason:
      'robots.txt disallows /catalogsearch/result and every URL with a query string (/*?); Crawl-delay 60.',
  },
  {
    providerId: 'wikidata',
    providerName: 'Wikidata',
    region: 'intl',
    reason:
      'robots.txt disallows /sparql (query.wikidata.org) and /w/ (api.php); test ISBNs also had no P212/P957 hits.',
  },
  {
    providerId: 'openalex',
    providerName: 'OpenAlex',
    region: 'intl',
    reason:
      'Scholarly works only and now requires an API key budget; Crossref covers the scholarly case.',
  },
]

export function buildRegistry(cfg: ProviderConfig): Map<ProviderId, RegisteredProvider> {
  return registryFrom(
    [
      new SeedProvider(),
      new OpenLibraryProvider(),
      new GoogleBooksProvider(cfg.googleApiKey),
      new CrossrefProvider(cfg.crossrefMailto),
    ],
    cfg.enabled,
  )
}

export function registryFrom(
  providers: MetadataProvider[],
  enabled: Partial<Record<ProviderId, boolean>> = {},
) {
  return new Map<ProviderId, RegisteredProvider>(
    providers.map((p) => [p.providerId, { provider: p, enabled: enabled[p.providerId] ?? true }]),
  )
}
