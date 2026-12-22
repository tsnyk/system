/**
 * animate International (animate.shop), a Shopify shop. VERIFIED live 2026-12-22.
 *
 * robots.txt allows /search and /products. The terms forbid copying images, so there are no photos.
 *
 * 1. GET /search/suggest.json?q=<barcode> → handles.
 * 2. GET /products/<handle>.json → the variants with their barcode.
 *
 * It ships from Japan at its own prices, so neither store nor price is offered: that is not
 * where the item was bought.
 */
import { parseJson, ProviderError, safeFetch } from '@/apps/books/providers/fetcher'
import { hostAllowed } from '@/apps/books/url'

import { normalizeBarcode } from '../barcode'
import { guessCategory } from '../category'
import { clean, isoDay } from '../text'
import type { LookupProduct } from '../types'
import type { LookupContext, LookupProvider } from './types'

const SITE = 'https://www.animate.shop'
const HOSTS = ['animate.shop']
const HANDLE = /^[\p{L}\p{N}_-]{1,255}$/u
/** product pages opened per search */
const MAX_PAGES = 2

interface ShopifyProduct {
  title?: unknown
  body_html?: unknown
  handle?: unknown
  /** the shop puts the series here */
  vendor?: unknown
  product_type?: unknown
  variants?: { sku?: unknown; barcode?: unknown }[]
}

export function parseSuggestions(text: string): string[] {
  const products = parseJson<{ resources?: { results?: { products?: { handle?: unknown }[] } } }>(
    text,
  )?.resources?.results?.products
  if (!Array.isArray(products))
    throw new ProviderError('unexpected_response', 'animate.shop search changed')
  return products.flatMap(({ handle }) =>
    typeof handle === 'string' && HANDLE.test(handle) ? [handle] : [],
  )
}

export function parseProduct(text: string, barcode: string | null): LookupProduct | null {
  const product = parseJson<{ product?: ShopifyProduct }>(text)?.product
  // "(1BOX=6)(Goods - Badge) Attack on Titan Acrylic Badge Collection"
  const [, box, kind, rest] =
    clean(product?.title)?.match(
      /^(?:\[\w+\]\s*)?(?:\(1BOX=(\d+)\)\s*)?(?:\(([^)]*)\)\s*)?(.+)$/i,
    ) ?? []
  if (!product || !rest || typeof product.handle !== 'string') return null
  const variants = Array.isArray(product.variants) ? product.variants : []
  const numbers = variants.flatMap(({ barcode: code, sku }) =>
    [code, sku].map((value) => (typeof value === 'string' ? normalizeBarcode(value) : null)),
  )
  const about = typeof product.body_html === 'string' ? product.body_html : ''
  const released = clean(about, 100_000)?.match(/Release Date: (\d{1,2})\/(\d{1,2})\/(\d{4})/)
  const goods = product.product_type === 'GOODS' || product.product_type === 'Figure'
  return {
    source: 'animate_international',
    sourceName: 'animate.shop',
    match: barcode && numbers.includes(barcode) ? 'exact' : 'similar',
    name: box ? `${rest} (box of ${box})` : rest,
    brand: clean(about.match(/Manufacturer:\s*([^<\n]+)/)?.[1], 200),
    // For music it is the artist.
    series: goods ? clean(product.vendor, 200) : undefined,
    category: guessCategory(kind, clean(product.product_type), rest),
    storeUrl: `${SITE}/products/${encodeURIComponent(product.handle)}`,
    releaseOn: released ? isoDay(released[3], released[1], released[2]) : undefined,
  }
}

export class AnimateInternationalProvider implements LookupProvider {
  readonly id = 'animate_international' as const
  readonly name = 'animate.shop'
  readonly limits = { minIntervalMs: 2000, maxPerMinute: 12 }

  private async get(path: string, ctx: LookupContext, passStatuses?: number[]) {
    return safeFetch(ctx, SITE + path, {
      allowHosts: HOSTS,
      httpsOnly: true,
      passStatuses,
      headers: { Accept: 'application/json', 'Accept-Language': 'en' },
    })
  }

  async findByBarcode(barcode: string, ctx: LookupContext): Promise<LookupProduct[]> {
    const query = new URLSearchParams({
      q: barcode,
      'resources[type]': 'product',
      'resources[limit]': '4',
    })
    const handles = parseSuggestions((await this.get(`/search/suggest.json?${query}`, ctx)).text)
    for (const handle of handles.slice(0, MAX_PAGES)) {
      const [product] = await this.readLink(handle, barcode, ctx)
      if (product?.match === 'exact') return [product]
    }
    return []
  }

  linkKey(url: URL): string | null {
    if (!hostAllowed(url.hostname, HOSTS)) return null
    const handle = url.pathname.match(/\/products\/([^/]+?)\/?$/)?.[1]
    try {
      const decoded = handle && decodeURIComponent(handle)
      return decoded && HANDLE.test(decoded) ? decoded : null
    } catch {
      return null
    }
  }

  async readLink(
    handle: string,
    barcode: string | null,
    ctx: LookupContext,
  ): Promise<LookupProduct[]> {
    const page = await this.get(`/products/${encodeURIComponent(handle)}.json`, ctx, [404])
    const product = page.status === 404 ? null : parseProduct(page.text, barcode)
    return product ? [product] : []
  }
}
