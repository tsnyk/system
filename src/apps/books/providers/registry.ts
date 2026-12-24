import type { ProviderId } from '../types'
import type { ProviderConfig } from '../config'
import { BnfProvider } from './bnf'
import { CrossrefProvider } from './crossref'
import { DoubanProvider } from './douban'
import { EsliteProvider } from './eslite'
import { GoogleBooksProvider } from './googlebooks'
import { KyoboProvider } from './kyobo'
import { MARC_LIBRARIES, MarcProvider } from './marc'
import { NaiinProvider } from './naiin'
import { NdlProvider } from './ndl'
import { OpenBdProvider } from './openbd'
import { OpenLibraryProvider } from './openlibrary'
import { PhoenixNextProvider } from './phoenix-next'
import { PorbaseProvider } from './porbase'
import { SbnProvider } from './sbn'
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
      new PhoenixNextProvider(),
      new NaiinProvider(),
      // Each for the ISBNs of its own language
      new OpenBdProvider(),
      new NdlProvider(),
      new KyoboProvider(),
      new DoubanProvider(),
      new EsliteProvider(),
      ...MARC_LIBRARIES.map((library) => new MarcProvider(library)),
      new BnfProvider(),
      new SbnProvider(),
      new PorbaseProvider(),
      // For every ISBN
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
