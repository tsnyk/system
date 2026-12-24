/**
 * National libraries that answer with MARC 21 records, the format of library catalogues. Public
 * services without a key. VERIFIED live 2026-12-24:
 *
 * - Germany: SRU of the Deutsche Nationalbibliothek (services.dnb.de; robots.txt disallows only
 *   /fize-service).
 * - Poland: data.bn.org.pl, the open data of the Biblioteka Narodowa (no robots.txt answer).
 * - Sweden: xsearch of Libris, the catalogue of the Swedish libraries (robots.txt disallows only /find).
 */
import type { NormalizedRecord, ProviderId } from '../types'
import type { RateLimitPolicy } from '../config'
import { isbnPrefixesOf } from '../language'
import {
  catalogueName,
  cleanList,
  cleanText,
  normalizeIsbnList,
  toIso6391,
} from '../discovery/text'
import { parseJson, ProviderError, safeFetch } from './fetcher'
import { elements, textOf } from './markup'
import type { MetadataProvider, ProviderContext } from './types'

export interface MarcField {
  tag: string
  /** the text of a control field (001–009) */
  text?: string
  subfields: [code: string, value: string][]
}
export type MarcRecord = MarcField[]

export function marcFromXml(xml: string): MarcRecord[] {
  const attribute = (attributes: string, name: string) =>
    attributes.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1] ?? ''
  // Split instead of matched: in SRU answers a <record> lies inside another <record>.
  return xml
    .split(/<(?:\w+:)?leader>/)
    .slice(1)
    .map((record) => [
      ...elements(record, 'controlfield').map(({ attributes, body }) => ({
        tag: attribute(attributes, 'tag'),
        text: body,
        subfields: [],
      })),
      ...elements(record, 'datafield').map(({ attributes, body }): MarcField => ({
        tag: attribute(attributes, 'tag'),
        subfields: elements(body, 'subfield').map((subfield) => [
          attribute(subfield.attributes, 'code'),
          textOf(subfield.body) ?? '',
        ]),
      })),
    ])
}

type JsonField = Record<string, string | { subfields?: Record<string, string>[] }>
/** The JSON form of MARC, `{ "245": { "subfields": [{ "a": "…" }] } }`. */
export const marcFromJson = (fields: JsonField[]): MarcRecord =>
  fields.flatMap((field) =>
    Object.entries(field).map(([tag, value]): MarcField =>
      typeof value === 'string'
        ? { tag, text: value, subfields: [] }
        : { tag, subfields: (value.subfields ?? []).flatMap((part) => Object.entries(part)) },
    ),
  )

/** Punctuation that MARC puts between its parts, and the marks around an article that is not sorted by. */
const plain = (value: string | undefined) =>
  cleanText(value?.replace(/[\u0088\u0089\u0098\u009c]/g, ''))
    ?.replace(/\s*[/:;=,]\s*$/, '')
    .replace(/([^.\s]{3,})\.$/, '$1')

const TRANSLATED = /^trl$|übers|tłum|övers|translat/i
const DRAWN = /^ill$|illustr|ilustr/i
const WRITTEN = /^aut$|^cre$|verfass|autor|författ|author/i

export function normalizeMarc(
  record: MarcRecord,
  isbn13: string,
  source: { providerId: ProviderId; providerName: string; providerUrl?: string; country: string },
): NormalizedRecord | null {
  const all = (tag: string, code: string) =>
    record
      .filter((field) => field.tag === tag)
      .flatMap(({ subfields }) => subfields.filter(([c]) => c === code).map(([, value]) => value))
  const first = (tag: string, code: string) => plain(all(tag, code)[0])

  const isbns = normalizeIsbnList(all('020', 'a'))
  const name = first('245', 'a')
  if (!name || !isbns.includes(isbn13)) return null

  const volumeNumber = first('245', 'n')?.match(/\d{1,4}/)?.[0]
  const people = (tag: string, wanted: (roles: string[]) => boolean) =>
    record
      .filter((field) => field.tag === tag)
      // With `t` it names another work, not a person who made this one.
      .filter(({ subfields }) => !subfields.some(([code]) => code === 't'))
      .filter(({ subfields }) =>
        wanted(
          subfields.filter(([code]) => code === 'e' || code === '4').map(([, value]) => value),
        ),
      )
      .map(({ subfields }) => catalogueName(subfields.find(([code]) => code === 'a')?.[1]))
  const role = (pattern: RegExp) => (roles: string[]) => roles.some((value) => pattern.test(value))

  // 264 is the newer field; it also names printers, which have no `b` or come later.
  const published = ['264', '260'].find((tag) => all(tag, 'b').length > 0) ?? '264'
  const pages = Number(
    first('300', 'a')?.match(/(\d{1,5})(?:,?\s*\[\d+\])?\s*(?:S|s|p|str|sid)[a-zö]*\b/)?.[1],
  )
  const original =
    first('240', 'a') ??
    record
      .find(
        ({ tag, subfields }) =>
          tag === '246' &&
          subfields.some(([code, value]) => code === 'i' && /orygin|origin/i.test(value)),
      )
      ?.subfields.find(([code]) => code === 'a')?.[1]
  const language =
    all('041', 'a')[0] ?? record.find(({ tag }) => tag === '008')?.text?.slice(35, 38)
  const number = volumeNumber && String(Number(volumeNumber))

  return {
    ...source,
    isbn13,
    isbns,
    title: number ? `${name} ${number}` : name,
    subtitle: first('245', 'p') ?? first('245', 'b'),
    originalTitle: original && plain(original) !== name ? plain(original) : undefined,
    series: number && name,
    volumeNumber: number,
    authors: cleanList([...people('100', () => true), ...people('700', role(WRITTEN))]),
    translators: cleanList(people('700', role(TRANSLATED))),
    illustrators: cleanList(people('700', role(DRAWN))),
    publisher: first(published, 'b'),
    publicationDate: all(published, 'c')[0]?.match(/\d{4}/)?.[0],
    edition: first('250', 'a'),
    language: toIso6391(language),
    originalLanguage: toIso6391(all('041', 'h')[0]),
    pageCount: pages > 0 ? pages : undefined,
    description: first('520', 'a'),
    subjects: cleanList(all('650', 'a').map(plain)),
    genres: cleanList(all('655', 'a').map(plain)),
  }
}

interface MarcLibrary {
  id: 'dnb' | 'bn_pl' | 'libris'
  name: string
  language: string
  country: string
  host: string
  search: (isbn13: string) => string
  read: (text: string) => MarcRecord[]
  /** the record's page, by its number in the catalogue */
  page?: (id: string) => string
}

const xml = (text: string) => {
  if (!/<(?:\w+:)?(?:searchRetrieveResponse|xsearch)\b/.test(text))
    throw new ProviderError('unexpected_response', 'Library answer changed')
  return marcFromXml(text)
}

export const MARC_LIBRARIES: MarcLibrary[] = [
  {
    id: 'dnb',
    name: 'German National Library',
    language: 'de',
    country: 'DE',
    host: 'services.dnb.de',
    search: (isbn) =>
      `https://services.dnb.de/sru/dnb?version=1.1&operation=searchRetrieve&query=num%3D${isbn}&recordSchema=MARC21-xml&maximumRecords=3`,
    read: xml,
    page: (id) => `https://d-nb.info/${id}`,
  },
  {
    id: 'bn_pl',
    name: 'National Library of Poland',
    language: 'pl',
    country: 'PL',
    host: 'data.bn.org.pl',
    search: (isbn) => `https://data.bn.org.pl/api/networks/bibs.json?isbnIssn=${isbn}&limit=3`,
    read: (text) => {
      const found = parseJson<{ bibs?: { marc?: { fields?: JsonField[] } }[] } | null>(text)?.bibs
      if (!Array.isArray(found))
        throw new ProviderError('unexpected_response', 'Library answer changed')
      return found.map(({ marc }) => marcFromJson(marc?.fields ?? []))
    },
  },
  {
    id: 'libris',
    name: 'Libris',
    language: 'sv',
    country: 'SE',
    host: 'libris.kb.se',
    search: (isbn) => `https://libris.kb.se/xsearch?query=isbn:${isbn}&format=marcxml&n=3`,
    read: xml,
    page: (id) => `https://libris.kb.se/bib/${id}`,
  },
]

export class MarcProvider implements MetadataProvider {
  readonly providerId: MarcLibrary['id']
  readonly providerName: string
  readonly region = 'intl' as const
  readonly sourceKind = 'national_library' as const
  readonly supports = ['isbn'] as const
  readonly verified = true
  readonly allowHosts: readonly string[]
  readonly isbnPrefixes: readonly string[]

  constructor(private readonly library: MarcLibrary) {
    this.providerId = library.id
    this.providerName = library.name
    this.allowHosts = [library.host]
    this.isbnPrefixes = isbnPrefixesOf(library.language)
  }

  getRateLimitPolicy(): RateLimitPolicy {
    return { minIntervalMs: 1000, maxPerMinute: 30 }
  }

  async searchByIsbn(isbn13: string, ctx: ProviderContext): Promise<NormalizedRecord[]> {
    const { search, read, page, country } = this.library
    const { text } = await safeFetch(ctx, search(isbn13), { allowHosts: this.allowHosts })
    for (const record of read(text)) {
      const id = record.find(({ tag }) => tag === '001')?.text?.trim()
      const normalized = normalizeMarc(record, isbn13, {
        providerId: this.providerId,
        providerName: this.providerName,
        providerUrl: page && id && /^\w+$/.test(id) ? page(id) : undefined,
        country,
      })
      if (normalized) return [normalized]
    }
    return []
  }
}
