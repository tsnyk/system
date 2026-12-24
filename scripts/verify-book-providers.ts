/**
 * Live check of the Books metadata sources: `pnpm books:verify [isbn …]`. Contacts the real
 * services, within their rate limits. Run it when lookups stop working or after adding a source.
 */
import { setTimeout as sleep } from 'node:timers/promises'

import { DISCOVERY_CONFIG } from '../src/apps/books/config'
import { identifyEdition, matchIsbn } from '../src/apps/books/discovery/stages'
import { hasIsbnPrefix, validateIsbn } from '../src/apps/books/isbn'
import { ProviderError } from '../src/apps/books/providers/fetcher'
import { buildRegistry } from '../src/apps/books/providers/registry'

const DEFAULT_ISBNS = [
  '9786165756693', // SE-ED: One Piece เล่ม 100
  '9786166247824', // Phoenix Next: a manga, volume 1
  '9784088725093', // openBD, National Diet Library, Open Library: ONE PIECE 1
  '9788936434120', // Kyobo: 소년이 온다
  '9787544253994', // Douban: 百年孤独
  '9786263219823', // eslite: 夫婦以上, 戀人未滿 2
  '9783551551672', // German National Library
  '9788380082113', // National Library of Poland
  '9789129688313', // Libris: Bröderna Lejonhjärta
  '9782070584628', // National Library of France
  '9788869183157', // OPAC SBN
  '9789722325332', // PORBASE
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
    const name = `  ${provider.providerName.padEnd(26)}`
    if (provider.providerId === 'google_books' && !process.env.BOOKS_GOOGLE_API_KEY) {
      print(`${name} skipped: BOOKS_GOOGLE_API_KEY is not set`)
      continue
    }
    if (!hasIsbnPrefix(isbn, provider.isbnPrefixes) || provider.appliesTo?.(isbn) === false)
      continue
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
