/**
 * animate Bangkok (animatebkk-online.com). VERIFIED live 2026-12-22.
 *
 * robots.txt allows everything, and the terms say nothing about automated requests.
 *
 * 1. GET /products?s=<barcode>, the site's own search. The page contains the results as
 *    `let products = [...]`. The shop's SKU is the barcode of the product; a new round of
 *    preorders gets "-2" behind it.
 * 2. GET /product/<slug> of the product found: its titles (tags) and categories.
 */
import { ProviderError, safeFetch } from '@/apps/books/providers/fetcher'
import { hostAllowed } from '@/apps/books/url'

import { normalizeBarcode } from '../barcode'
import { guessCategory } from '../category'
import { clean, isoDay, plain } from '../text'
import type { LookupProduct } from '../types'
import type { LookupContext, LookupProvider } from './types'

const SITE = 'https://animatebkk-online.com'
const HOSTS = ['animatebkk-online.com']
const MAX_RESULTS = 3

const base = {
  source: 'animate_bangkok',
  sourceName: 'animate Bangkok',
  store: 'animate Bangkok',
  currency: 'THB',
} as const

interface ShopProduct {
  name?: unknown
  slug?: unknown
  sku?: unknown
  price?: unknown
  current_price?: unknown
  is_purchase_points_only?: unknown
  /** DD-MM-YYYY */
  jp_release?: unknown
  thumb_file?: unknown
  product_type?: unknown
}

/** Photos come only from the shop's own upload folder. */
export function photoUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || !URL.canParse(value)) return undefined
  const url = new URL(value)
  if (url.protocol === 'http:') url.protocol = 'https:'
  const ours =
    url.protocol === 'https:' &&
    !url.port &&
    !url.username &&
    hostAllowed(url.hostname, HOSTS) &&
    url.pathname.startsWith('/wp-content/uploads/')
  return ours ? url.href : undefined
}

const pageUrl = (slug: string) => `${SITE}/product/${encodeURIComponent(slug)}`

/** Without notes such as "*รอบ2*" (second round) or "*ระบุแบบได้*" (choose the design). */
const productName = (value: unknown) =>
  clean(
    typeof value === 'string'
      ? value.replace(/\*[^*]*[ก-๛][^*]*\*/g, ' ').replace(/\[pre-?order\]/gi, ' ')
      : value,
  )

function priceText(value: unknown): string | undefined {
  const price = typeof value === 'string' ? Number(value.replaceAll(',', '')) : value
  return typeof price === 'number' && Number.isFinite(price) && price > 0
    ? price.toFixed(2)
    : undefined
}

const day = (value: unknown) => {
  const parts = typeof value === 'string' && value.trim().match(/^(\d{2})[-/](\d{2})[-/](\d{4})$/)
  return parts ? isoDay(parts[3], parts[2], parts[1]) : undefined
}

/** Names are written as "<series> - <product>". */
function splitName(name: string): { series?: string; product: string } {
  const [, series, product] = name.match(/^(.+?)\s+[-–]\s+(.+)$/) ?? []
  return series ? { series, product } : { product: name }
}

function toProduct(entry: ShopProduct, match: LookupProduct['match']): LookupProduct | null {
  const name = productName(entry.name)
  const slug = typeof entry.slug === 'string' ? entry.slug : ''
  if (!name || !slug || entry.product_type === 'kuji') return null
  const { series, product } = splitName(name)
  return {
    ...base,
    match,
    name,
    series,
    category: guessCategory(product),
    storeUrl: pageUrl(slug),
    price: entry.is_purchase_points_only
      ? undefined
      : priceText(entry.current_price ?? entry.price),
    releaseOn: day(entry.jp_release),
    photoUrl: photoUrl(entry.thumb_file),
  }
}

/**
 * Reads the search page for `barcode`. Throws when it does not look as expected.
 * `asked`: the number as it was sent.
 */
export function parseSearch(html: string, barcode: string, asked = barcode): LookupProduct[] {
  const [, json, searched] =
    html.match(/let products = (\[[^\n]*\]);\s*\n\s*let _search = '([^'\n]*)'/) ?? []
  if (!json || searched !== asked)
    throw new ProviderError('unexpected_response', 'animate Bangkok search page changed')
  let entries: ShopProduct[]
  try {
    entries = JSON.parse(json) as ShopProduct[]
  } catch {
    throw new ProviderError('parse_error', 'Invalid product list')
  }
  const skuOf = ({ sku }: ShopProduct) => (typeof sku === 'string' ? sku.trim() : '')
  const own = entries.filter(
    (entry) => /^\d+$/.test(skuOf(entry)) && normalizeBarcode(skuOf(entry)) === barcode,
  )
  // Later rounds of the same product, newest first.
  const rounds = entries.filter((entry) => {
    const [, number] = skuOf(entry).match(/^(\d+)-\d*$/) ?? []
    return number !== undefined && normalizeBarcode(number) === barcode
  })
  const exact = own.length > 0 ? own : rounds.slice(0, 1)
  if (exact.length > 0)
    return exact.flatMap((entry) => toProduct(entry, 'exact') ?? []).slice(0, MAX_RESULTS)
  // For example a set: the number is part of its SKU.
  const similar = entries.filter((entry) => skuOf(entry).split(/\D+/).includes(asked))
  return similar.flatMap((entry) => toProduct(entry, 'similar') ?? []).slice(0, MAX_RESULTS)
}

/** Without the 0 that makes a UPC-A an EAN-13: the search finds it inside the longer form too. */
const printed = (barcode: string) => barcode.replace(/^0(?=\d{12}$)/, '')

export interface ShopPage {
  name: string
  skus: string[]
  categories: string[]
  tags: string[]
  releaseOn?: string
  price?: string
  photoUrl?: string
}

export function parsePage(html: string): ShopPage | null {
  const details = html.split('class="product__details__text"')[1]
  const name = productName(details?.match(/<h3>([\s\S]*?)<\/h3>/)?.[1])
  if (!details || !name) return null
  const spec = details.split('class="product__details__spec"')[1]?.split('<section')[0] ?? ''
  const links = (kind: string) =>
    [...spec.matchAll(new RegExp(`/product-${kind}/[^>]*>([\\s\\S]*?)</a>`, 'g'))].flatMap(
      ([, text]) => clean(text) ?? [],
    )
  const price = details
    .split('class="product__details__price"')[1]
    ?.split('</div>')[0]
    .match(/฿\s*([\d,]+(?:\.\d+)?)/)?.[1]
  return {
    name,
    skus: (clean(spec.match(/class="txt sku">([\s\S]*?)<\/span>/)?.[1], 5000) ?? '')
      .split(/[\s,]+/)
      .filter(Boolean),
    categories: links('category'),
    tags: links('tag'),
    releaseOn: day(clean(spec.match(/RELEASE:[\s\S]*?class="txt">([\s\S]*?)<\/span>/)?.[1])),
    price: priceText(price),
    photoUrl: photoUrl(
      html.match(/<meta property="og:image"\s+content="([^"]*)"/)?.[1]?.replaceAll('&amp;', '&'),
    ),
  }
}

const NOT_A_TITLE = /^(?:pre-?order|with bonus|new|sale|others?)$/i

/** Adds what only the product page tells: titles are its tags, and so are characters. */
export function withPage(product: LookupProduct, page: ShopPage): LookupProduct {
  const parts = splitName(product.name)
  const kinds = new Set(page.categories.map(plain))
  const tags = page.tags.filter((tag) => !NOT_A_TITLE.test(tag) && !kinds.has(plain(tag)))
  const series = parts.series && plain(parts.series)
  const spelled = tags.find((tag) =>
    series ? plain(tag) === series : plain(parts.product).startsWith(plain(tag)),
  )
  const words = ` ${parts.product.toLowerCase()} `
  // A tag that is named in the product, next to the series, is who it shows.
  const characters = series
    ? tags.filter((tag) => {
        const name = plain(tag)
        if (series.includes(name) || name.includes(series)) return false
        const at = words.indexOf(tag.toLowerCase())
        return at > 0 && !/[\p{L}\p{N}]/u.test(words[at - 1] + words[at + tag.length])
      })
    : []
  return {
    ...product,
    series: spelled ?? product.series,
    characters: characters.length > 0 ? characters : undefined,
    category: product.category ?? guessCategory(...page.categories),
    releaseOn: product.releaseOn ?? page.releaseOn,
  }
}

export class AnimateBangkokProvider implements LookupProvider {
  readonly id = base.source
  readonly name = base.sourceName
  readonly limits = { minIntervalMs: 2000, maxPerMinute: 12 }

  private async page(slug: string, ctx: LookupContext): Promise<ShopPage | null> {
    const response = await safeFetch(ctx, pageUrl(slug), {
      allowHosts: HOSTS,
      httpsOnly: true,
      passStatuses: [404],
      headers: { Accept: 'text/html' },
    })
    return response.status === 404 ? null : parsePage(response.text)
  }

  async findByBarcode(barcode: string, ctx: LookupContext): Promise<LookupProduct[]> {
    const number = printed(barcode)
    const response = await safeFetch(ctx, `${SITE}/products?s=${number}`, {
      allowHosts: HOSTS,
      httpsOnly: true,
      headers: { Accept: 'text/html' },
    })
    const products = parseSearch(response.text, barcode, number)
    if (products.length !== 1 || products[0].match !== 'exact') return products
    try {
      const slug = decodeURIComponent(products[0].storeUrl!.split('/product/')[1])
      const page = await this.page(slug, ctx)
      return page ? [withPage(products[0], page)] : products
    } catch (error) {
      ctx.onProblem(error)
      return products
    }
  }

  linkKey(url: URL): string | null {
    if (!hostAllowed(url.hostname, HOSTS)) return null
    const slug = url.pathname.match(/^\/product\/([^/]+)\/?$/)?.[1]
    try {
      return slug ? decodeURIComponent(slug) : null
    } catch {
      return null
    }
  }

  async readLink(
    slug: string,
    barcode: string | null,
    ctx: LookupContext,
  ): Promise<LookupProduct[]> {
    const page = await this.page(slug, ctx)
    if (!page) return []
    const { series, product } = splitName(page.name)
    const listed = page.skus.some((sku) => normalizeBarcode(sku.replace(/-\d*$/, '')) === barcode)
    return [
      withPage(
        {
          ...base,
          match: barcode && listed ? 'exact' : 'similar',
          name: page.name,
          series,
          category: guessCategory(product),
          storeUrl: pageUrl(slug),
          price: page.price,
          releaseOn: page.releaseOn,
          photoUrl: page.photoUrl,
        },
        page,
      ),
    ]
  }
}
