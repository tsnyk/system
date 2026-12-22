/**
 * Live check of the Books metadata sources: `pnpm books:verify [isbn …]`. Contacts the real
 * services, within their rate limits. Run it when lookups stop working or after adding a source.
 */
import { setTimeout as sleep } from 'node:timers/promises'

import { DISCOVERY_CONFIG } from '../src/apps/books/config'
import { identifyEdition, matchIsbn } from '../src/apps/books/discovery/stages'
import { validateIsbn } from '../src/apps/books/isbn'
import { ProviderError } from '../src/apps/books/providers/fetcher'
import { buildRegistry } from '../src/apps/books/providers/registry'

const DEFAULT_ISBNS = [
  '9786165756693', // SE-ED: One Piece เล่ม 100
  '9784088725093', // Open Library: ONE PIECE 1 (Japanese original)
  '9781789450712', // Crossref: Optimization and Machine Learning
]

const registry = buildRegistry({
  enabled: {},
  googleApiKey: process.env.BOOKS_GOOGLE_API_KEY,
  crossrefMailto: process.env.BOOKS_CROSSREF_MAILTO,
})
const print = (line: string) => process.stdout.write(`${line}\n`)
const args = process.argv.slice(2)

for (const input of args.length > 0 ? args : DEFAULT_ISBNS) {
  const { normalizedIsbn: isbn, validationMessage } = validateIsbn(input)
  print(`\n${input}${isbn ? '' : `: ${validationMessage}`}`)
  if (!isbn) continue
  for (const { provider } of registry.values()) {
    const name = `  ${provider.providerName.padEnd(13)}`
    if (provider.providerId === 'google_books' && !process.env.BOOKS_GOOGLE_API_KEY) {
      print(`${name} skipped: BOOKS_GOOGLE_API_KEY is not set`)
      continue
    }
    if (provider.appliesTo && !provider.appliesTo(isbn)) {
      print(`${name} skipped: not for this ISBN`)
      continue
    }
    try {
      const records = await provider.searchByIsbn(isbn, {
        fetch: (url, init) => fetch(url, init),
        timeoutMs: DISCOVERY_CONFIG.providerTimeoutMs,
        pace: () => sleep(provider.getRateLimitPolicy().minIntervalMs),
      })
      if (records.length === 0) print(`${name} no match`)
      for (const record of records) {
        const facts = [
          matchIsbn(isbn, record),
          identifyEdition(record).edition,
          record.title,
          record.authors?.join('; '),
          record.publisher,
          record.publicationDate,
          record.pageCount && `${record.pageCount} pages`,
          record.coverImageUrl ? 'cover' : 'no cover',
        ]
        print(`${name} ${facts.filter(Boolean).join(' | ')}`)
      }
    } catch (error) {
      const reason = error instanceof ProviderError ? `${error.category} ${error.httpStatus ?? ''}` : error
      print(`${name} ERROR ${reason}`)
    }
  }
}
