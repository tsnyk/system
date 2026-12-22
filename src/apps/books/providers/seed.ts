/**
 * SE-ED (se-ed.com) — Thai bookstore. VERIFIED live 2026-12-11.
 *
 * robots.txt (www.se-ed.com): `Allow: /`, disallows only account/cart/checkout paths.
 * mp-api.se-ed.com/robots.txt: 404 (no restrictions).
 *
 * 1. Search JSON API used by the site itself:
 *    GET https://mp-api.se-ed.com/web-bff/search-product?filter.keyword=<isbn>&option.limit=10
 *    Physical books carry the ISBN as variants[].sku; an ISBN keyword returns that exact product.
 * 2. Product page https://www.se-ed.com/physical/<slug>-<id> (308 → canonical slug, same host):
 *    JSON-LD Product (name, image, sku, price) + __NEXT_DATA__ with a rich-text "detail"
 *    containing labelled lines: ผู้เขียน (author), ผู้แปล (translator), สำนักพิมพ์ (publisher),
 *    ชื่อเรื่องต้นฉบับ (original title), ISBN … (ปกอ่อน) N หน้า.
 */
import { stripPlace } from '../cleanup'
import type { NormalizedRecord } from '../types'
import type { RateLimitPolicy } from '../config'
import { parseJson, ProviderError, safeFetch } from './fetcher'
import { safeUrl } from '../url'
import { asIsbn13, cleanList, cleanText, extractVolume, normalizeIsbnList } from '../discovery/text'
import type { MetadataProvider, ProviderContext, TitleQuery } from './types'

const API = 'https://mp-api.se-ed.com/web-bff/search-product'
const SITE = 'https://www.se-ed.com'
const HOSTS = ['www.se-ed.com', 'mp-api.se-ed.com']
const IMG_HOSTS = ['mp-static.se-ed.com']

interface SeedPhysical {
  id: string
  name?: string
  cover?: string
  tags?: string[]
  variants?: { sku?: string }[]
  orderedCategories?: { name?: string; level?: number }[]
  detail?: string
}
interface SeedSearch {
  products?: { physicalProduct?: { physicalProduct?: SeedPhysical } }[]
}

interface ProductLd {
  '@type'?: string
  name?: string
  image?: string
  offers?: { url?: string; price?: string | number; priceCurrency?: string }
}
interface RichTextNode {
  type?: string
  text?: string
  children?: RichTextNode[]
}

export interface SeedProductPage {
  product: SeedPhysical
  detailText: string
  ld?: ProductLd
  url?: string
}

/** Flatten SE-ED's Lexical rich-text JSON into plain text lines. */
export function flattenDetail(detail: string | undefined): string {
  if (!detail) return ''
  let root: RichTextNode | undefined
  try {
    root = JSON.parse(detail)?.root
  } catch {
    return ''
  }
  const out: string[] = []
  const walk = (n: RichTextNode | undefined) => {
    if (!n) return
    if (n.type === 'text' && typeof n.text === 'string') out.push(n.text)
    else if (n.type === 'linebreak') out.push('\n')
    if (Array.isArray(n.children)) {
      n.children.forEach(walk)
      if (n.type === 'paragraph' || n.type === 'heading' || n.type === 'listitem') out.push('\n')
    }
  }
  walk(root)
  return out.join('')
}

export function parseProductPage(html: string): SeedProductPage | null {
  const nd = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)
  if (!nd?.[1]) return null
  let next: { props?: { pageProps?: { meta?: { physicalProduct?: SeedPhysical } } } } | null
  try {
    next = JSON.parse(nd[1])
  } catch {
    throw new ProviderError('parse_error', 'SE-ED page data unreadable')
  }
  const product: SeedPhysical | undefined = next?.props?.pageProps?.meta?.physicalProduct
  if (!product?.id) return null
  let ld: ProductLd | undefined
  for (const m of html.matchAll(
    /<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g,
  )) {
    try {
      const j = JSON.parse(m[1]) as ProductLd | null
      if (j?.['@type'] === 'Product') ld = j
    } catch {
      /* ignore */
    }
  }
  return { product, detailText: flattenDetail(product.detail), ld, url: ld?.offers?.url }
}

const LABELS: [RegExp, string][] = [
  [/^ผู้เขียน/, 'author'],
  [/^ผู้แต่ง/, 'author'],
  [/^ผู้แปล/, 'translator'],
  [/^ผู้วาด|^ภาพประกอบ/, 'illustrator'],
  [/^สำนักพิมพ์ต้นฉบับ/, 'originalPublisher'],
  [/^สำนักพิมพ์/, 'publisher'],
  [/^ชื่อเรื่องต้นฉบับ/, 'originalTitle'],
  [/^ISBN/i, 'isbn'],
]

export function parseDetailFields(text: string): Record<string, string[]> {
  const fields: Record<string, string[]> = {}
  for (const rawLine of text.split('\n')) {
    const line = rawLine.replace(/ /g, ' ').trim()
    for (const [re, key] of LABELS) {
      const m = line.match(re)
      if (!m) continue
      const value = line
        .slice(m[0].length)
        .replace(/^[\s:：]+/, '')
        .trim()
      if (value) (fields[key] ??= []).push(value)
      break
    }
  }
  return fields
}

function splitNames(v?: string[]): string[] | undefined {
  if (!v) return undefined
  return cleanList(v.flatMap((s) => s.split(/\s*[,،、]\s*|\s+และ\s+/)))
}

function section(text: string, heading: string): string | undefined {
  const idx = text.indexOf(heading)
  if (idx < 0) return undefined
  const after = text.slice(idx).split('\n').slice(1).join('\n')
  const end = after.search(/\n(สารบัญ|ข้อมูลหนังสือ|คำค้นหาที่เกี่ยวข้อง)\s*:/)
  return cleanText(end >= 0 ? after.slice(0, end) : after)
}

export function normalizeSeed(page: SeedProductPage): NormalizedRecord | null {
  const p = page.product
  const f = parseDetailFields(page.detailText)
  const isbnLine = f.isbn?.[0] ?? ''
  const skus = (p.variants ?? []).map((v) => v.sku).filter((s): s is string => !!s)
  const isbns = normalizeIsbnList([...skus, ...(isbnLine.match(/\d[\d-]{8,}[\dX]/g) ?? [])])
  const name = cleanText(p.name) ?? cleanText(page.ld?.name)
  if (!name) return null
  const title = stripPlace(name)
  const pages = isbnLine.match(/(\d+)\s*หน้า/)
  const format = /ปกแข็ง/.test(isbnLine)
    ? 'hardcover'
    : /ปกอ่อน/.test(isbnLine)
      ? 'paperback'
      : undefined
  const publisher = cleanText(f.publisher?.[0]?.replace(/,?\s*สนพ\.?$/, ''))
  const originalTitle = cleanText(f.originalTitle?.[0])
  let originalPublisher = cleanText(f.originalPublisher?.[0])
  // SE-ED sometimes repeats the original title in the original-publisher field: not a publisher.
  if (originalPublisher && originalTitle && originalPublisher === originalTitle)
    originalPublisher = undefined
  const price = page.ld?.offers?.price
    ? `${page.ld.offers.price} ${page.ld.offers.priceCurrency ?? ''}`.trim()
    : undefined
  const providerUrl = safeUrl(page.url, HOSTS) ?? `${SITE}/physical/x-${encodeURIComponent(p.id)}`
  return {
    providerId: 'seed',
    providerName: 'SE-ED',
    providerUrl,
    isbn13: isbns.find((i) => skus.includes(i)) ?? isbns[0],
    isbns,
    title,
    originalTitle,
    volumeNumber: extractVolume(title),
    authors: splitNames(f.author),
    translators: splitNames(f.translator),
    illustrators: splitNames(f.illustrator),
    publisher,
    originalPublisher,
    format,
    pageCount: pages ? Number(pages[1]) : undefined,
    description: section(page.detailText, 'เนื้อหาโดยสังเขป'),
    coverImageUrl: safeUrl(p.cover ?? page.ld?.image, IMG_HOSTS),
    genres: cleanList(
      (p.orderedCategories ?? []).filter((c) => (c.level ?? 0) >= 2).map((c) => c.name),
    ),
    subjects: cleanList(p.tags),
    country: 'TH',
    price,
  }
}

/** Lightweight record from a search hit only (used for title search lists). */
function normalizeSearchHit(p: SeedPhysical): NormalizedRecord | null {
  const name = cleanText(p.name)
  if (!name) return null
  const title = stripPlace(name)
  const isbns = normalizeIsbnList((p.variants ?? []).map((v) => v.sku))
  return {
    providerId: 'seed',
    providerName: 'SE-ED',
    providerUrl: `${SITE}/physical/x-${encodeURIComponent(p.id)}`,
    isbn13: isbns[0],
    isbns,
    title,
    volumeNumber: extractVolume(title),
    coverImageUrl: safeUrl(p.cover, IMG_HOSTS),
    subjects: cleanList(p.tags),
    country: 'TH',
  }
}

export class SeedProvider implements MetadataProvider {
  readonly providerId = 'seed' as const
  readonly providerName = 'SE-ED'
  readonly region = 'th' as const
  readonly sourceKind = 'thai_bookstore' as const
  readonly supports = ['isbn', 'title'] as const
  readonly verified = true
  readonly allowHosts = HOSTS

  getRateLimitPolicy(): RateLimitPolicy {
    return { minIntervalMs: 1000, maxPerMinute: 30 }
  }

  private async search(
    keyword: string,
    limit: number,
    ctx: ProviderContext,
  ): Promise<SeedPhysical[]> {
    const u = new URL(API)
    u.searchParams.set('filter.keyword', keyword)
    u.searchParams.set('option.limit', String(limit))
    const res = await safeFetch(ctx, u.toString(), {
      allowHosts: HOSTS,
      headers: { Accept: 'application/json' },
    })
    const j = parseJson<SeedSearch>(res.text)
    if (!j || !Array.isArray(j.products))
      throw new ProviderError('unexpected_response', 'SE-ED search shape changed')
    return j.products
      .map((x) => x.physicalProduct?.physicalProduct)
      .filter((x): x is SeedPhysical => !!x?.id)
  }

  private async product(id: string, ctx: ProviderContext): Promise<SeedProductPage | null> {
    const res = await safeFetch(ctx, `${SITE}/physical/x-${encodeURIComponent(id)}`, {
      allowHosts: HOSTS,
      passStatuses: [404],
      headers: { Accept: 'text/html' },
    })
    if (res.status === 404) return null
    const page = parseProductPage(res.text)
    if (page && !page.url) page.url = res.url
    return page
  }

  async searchByIsbn(isbn13: string, ctx: ProviderContext): Promise<NormalizedRecord[]> {
    const hits = await this.search(isbn13, 10, ctx)
    const exact = hits.filter((h) =>
      (h.variants ?? []).some((v) => asIsbn13(v.sku ?? '') === isbn13),
    )
    const out: NormalizedRecord[] = []
    for (const h of exact.slice(0, 2)) {
      const page = await this.product(h.id, ctx)
      const rec = page ? normalizeSeed(page) : normalizeSearchHit(h)
      if (rec) out.push(rec)
    }
    return out
  }

  linkKey(url: URL): string | null {
    if (!/^(?:www\.)?se-ed\.com$/i.test(url.hostname)) return null
    // /physical/<slug>-<id>
    return url.pathname.match(/^\/physical\/(?:[^/]*-)?([a-z0-9]{8,40})\/?$/i)?.[1] ?? null
  }

  async getByLinkKey(key: string, ctx: ProviderContext): Promise<NormalizedRecord[]> {
    const page = await this.product(key, ctx)
    const record = page && normalizeSeed(page)
    return record ? [record] : []
  }

  async searchByTitle(q: TitleQuery, ctx: ProviderContext): Promise<NormalizedRecord[]> {
    const kw = [q.title, q.volume ? `เล่ม ${q.volume}` : ''].filter(Boolean).join(' ')
    const hits = await this.search(kw, 10, ctx)
    const out: NormalizedRecord[] = []
    for (const [i, h] of hits.entries()) {
      // enrich the top 3 with product-page details; the rest stay lightweight
      const page = i < 3 ? await this.product(h.id, ctx) : null
      const rec = page ? normalizeSeed(page) : normalizeSearchHit(h)
      if (rec) out.push(rec)
    }
    return out
  }
}
