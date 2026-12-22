/**
 * UPCitemdb, an open barcode database. VERIFIED live 2026-12-22.
 *
 * GET /prod/trial/lookup?upc=<barcode>: free without a key, 100 lookups a day. Mostly figures sold
 * in the USA. Its names come from sellers. Prices and photos of those sellers are not used.
 */
import { parseJson, ProviderError, safeFetch } from '@/apps/books/providers/fetcher'

import { normalizeBarcode } from '../barcode'
import { guessCategory } from '../category'
import { clean } from '../text'
import type { LookupProduct } from '../types'
import type { LookupContext, LookupProvider } from './types'

interface UpcItem {
  ean?: unknown
  upc?: unknown
  title?: unknown
  brand?: unknown
  category?: unknown
}

export function parseItems(text: string, barcode: string): LookupProduct[] {
  const items = parseJson<{ items?: UpcItem[] }>(text)?.items
  if (!Array.isArray(items))
    throw new ProviderError('unexpected_response', 'UPCitemdb answer changed')
  return items.flatMap(({ ean, upc, title, brand, category }): LookupProduct[] => {
    const name = clean(title)
    const own = [ean, upc].some(
      (code) => typeof code === 'string' && normalizeBarcode(code) === barcode,
    )
    if (!name || !own) return []
    return [
      {
        source: 'upcitemdb',
        sourceName: 'UPCitemdb',
        match: 'exact',
        name,
        brand: clean(brand, 200),
        category: guessCategory(name, clean(category)),
      },
    ]
  })
}

export class UpcItemDbProvider implements LookupProvider {
  readonly id = 'upcitemdb' as const
  readonly name = 'UPCitemdb'
  readonly limits = { minIntervalMs: 2000, maxPerMinute: 6 }

  appliesTo(barcode: string): boolean {
    return barcode.length === 13
  }

  async findByBarcode(barcode: string, ctx: LookupContext): Promise<LookupProduct[]> {
    const { text } = await safeFetch(
      ctx,
      `https://api.upcitemdb.com/prod/trial/lookup?upc=${barcode}`,
      {
        allowHosts: ['api.upcitemdb.com'],
        httpsOnly: true,
        headers: { Accept: 'application/json' },
      },
    )
    return parseItems(text, barcode)
  }
}
