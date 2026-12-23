import { addToList, type ListValue } from '@/lib/list-value'

import { guessCategory, guessSeries } from './guess'
import { validateIsbn } from './isbn'
import { editionLanguage, isbnLanguage } from './language'
import type {
  AggregatedMetadata,
  Book,
  BookFacets,
  BookInput,
  Candidate,
  MatchType,
  MetadataSearchResponse,
  NormalizedRecord,
} from './types'

interface FieldDef {
  key: string
  label: string
  hint?: string
  required?: boolean
  multiline?: boolean
  wide?: boolean
  type?: 'date'
}

const LIST_HINT = 'separate with ;'

export const MAIN_FIELDS = [
  { key: 'title', label: 'Title', required: true, wide: true },
  { key: 'series', label: 'Series' },
  { key: 'volumeNumber', label: 'Volume' },
  { key: 'subtitle', label: 'Subtitle', wide: true },
  { key: 'authors', label: 'Authors', hint: LIST_HINT },
  { key: 'translators', label: 'Translators', hint: LIST_HINT },
  { key: 'publisher', label: 'Publisher' },
  { key: 'language', label: 'Language', hint: 'e.g. th, ja, en' },
  { key: 'publicationDate', label: 'Publication date' },
  { key: 'pageCount', label: 'Pages' },
  { key: 'price', label: 'Price', hint: 'THB' },
  { key: 'purchasedOn', label: 'Bought on', type: 'date' },
  { key: 'coverImageUrl', label: 'Cover image URL', wide: true },
  { key: 'description', label: 'Description', multiline: true, wide: true },
] as const satisfies readonly FieldDef[]

export const MORE_FIELDS = [
  { key: 'originalTitle', label: 'Original title' },
  { key: 'originalPublisher', label: 'Original publisher' },
  { key: 'originalLanguage', label: 'Original language', hint: 'e.g. ja' },
  { key: 'country', label: 'Country', hint: 'e.g. TH' },
  { key: 'edition', label: 'Edition' },
  { key: 'format', label: 'Format', hint: 'e.g. paperback' },
  { key: 'genres', label: 'Genres', hint: LIST_HINT },
  { key: 'subjects', label: 'Subjects', hint: LIST_HINT },
] as const satisfies readonly FieldDef[]

/** What the sources can fill in. */
const FIELDS = [...MAIN_FIELDS, ...MORE_FIELDS]

export type FieldKey = (typeof FIELDS)[number]['key'] | 'category'
export type FormValues = Record<FieldKey, string>
export type FormSources = Partial<Record<FieldKey, Book['metadataSources'][string]>>

export const FIELD_LABEL: Record<string, string> = {
  isbn: 'ISBN',
  category: 'Category',
  tags: 'Tags',
  // of a wish
  currency: 'Currency',
  url: 'Link',
  notes: 'Notes',
  ...Object.fromEntries(FIELDS.map((field) => [field.key, field.label])),
}

/** Names the user can pick from. */
export type BookOptions = Pick<BookFacets, 'categories' | 'tags' | 'series'>

/** The editor's state. `filled` marks fields the last applied result wrote and nobody edited since. */
export interface FormState {
  values: FormValues
  tags: ListValue
  sources: FormSources
  filled: ReadonlySet<FieldKey>
}

/** Metadata the user can apply: one candidate, or the combination of all exact matches. */
export interface MetadataOffer {
  values: Partial<FormValues>
  /** the title before it was cleaned up, if it was: it can name the kind of book */
  sourceTitle?: string
  sources: FormSources
  matchType: MatchType
  confidence: number | null
  isbn13: string | null
}

function toText(value: unknown): string {
  if (value === undefined || value === null) return ''
  // ";" rather than ",": names such as "Oda, Eiichiro" contain commas.
  if (Array.isArray(value))
    return value
      .map(String)
      .filter((item) => item.trim())
      .join('; ')
  return String(value)
}
export const isExact = (type: MatchType) => type === 'exact_isbn' || type === 'isbn_equivalent'

export const splitList = (value: string) =>
  value
    .split(';')
    .map((item) => item.trim())
    .filter(Boolean)

export function emptyForm(): FormState {
  return {
    values: {
      ...(Object.fromEntries(FIELDS.map((field) => [field.key, ''])) as FormValues),
      category: '',
    },
    tags: { items: [], draft: '' },
    sources: {},
    filled: new Set(),
  }
}

export function formFromBook(book: Book): FormState {
  const { values } = emptyForm()
  const sources: FormSources = {}
  for (const key of Object.keys(values) as FieldKey[]) {
    values[key] = toText(book[key])
    if (book.metadataSources[key]) sources[key] = book.metadataSources[key]
  }
  return { values, tags: { items: book.tags, draft: '' }, sources, filled: new Set() }
}

export function editField(form: FormState, key: FieldKey, value: string): FormState {
  const sources = { ...form.sources }
  delete sources[key]
  const filled = new Set(form.filled)
  filled.delete(key)
  return { ...form, values: { ...form.values, [key]: value }, sources, filled }
}

/** "115 THB" → "115"; '' for other currencies. */
export function priceInBaht(price: unknown): string {
  return /^(\d{1,10}(?:\.\d{1,2})?)(?:\s*THB)?$/i.exec(String(price ?? '').trim())?.[1] ?? ''
}

/** Shops rarely name the language; the ISBN usually tells. */
function withLanguage(offer: MetadataOffer): MetadataOffer {
  const language = editionLanguage(offer.isbn13, offer.values.language)
  if (!language || language === offer.values.language) return offer
  const sources = { ...offer.sources }
  delete sources.language
  return { ...offer, values: { ...offer.values, language }, sources }
}

/** `searchedIsbn`: the ISBN of the search that found the candidate, if it was an ISBN search. */
export function offerFromCandidate(
  { record, matchType, score }: Candidate,
  searchedIsbn?: string,
): MetadataOffer {
  const offer: MetadataOffer = {
    values: {},
    sourceTitle: record.sourceTitle,
    sources: {},
    matchType,
    confidence: score,
    // An exact match may list the searched number next to its main one (print + e-book).
    isbn13: (isExact(matchType) && searchedIsbn) || (record.isbn13 ?? record.isbns[0] ?? null),
  }
  for (const { key } of FIELDS) {
    const value = key in record ? record[key as keyof typeof record] : undefined
    const text = key === 'price' ? priceInBaht(record.price) : toText(value)
    if (!text) continue
    offer.values[key] = text
    offer.sources[key] = {
      providerId: record.providerId,
      providerName: record.providerName,
      ...(record.providerUrl ? { url: record.providerUrl } : {}),
    }
  }
  return withLanguage(offer)
}

/** `exact` are the candidates the aggregation was built from, best first. */
export function offerFromAggregated(
  aggregated: AggregatedMetadata,
  exact: Candidate[],
  isbn13: string,
): MetadataOffer {
  const urls = new Map(exact.map(({ record }) => [record.providerId, record.providerUrl]))
  const offer: MetadataOffer = {
    values: {},
    sourceTitle: aggregated.fields.sourceTitle?.value as string | undefined,
    sources: {},
    matchType: exact[0]?.matchType ?? 'exact_isbn',
    confidence: exact[0]?.score ?? null,
    isbn13,
  }
  for (const { key } of FIELDS) {
    const field = aggregated.fields[key as keyof NormalizedRecord]
    const text = key === 'price' ? priceInBaht(field?.value) : toText(field?.value)
    if (!field || !text) continue
    const url = urls.get(field.providerId)
    offer.values[key] = text
    offer.sources[key] = {
      providerId: field.providerId,
      providerName: field.providerName,
      ...(url ? { url } : {}),
    }
  }
  return withLanguage(offer)
}

/** The best result that is certainly this book, or null: approximate ones are for the user to pick. */
export function bestOffer({
  candidates,
  aggregated,
  normalizedIsbn,
}: MetadataSearchResponse): MetadataOffer | null {
  const exact = candidates.filter((candidate) => isExact(candidate.matchType))
  if (exact.length === 0) return null
  return aggregated && aggregated.sourceProviders.length > 1
    ? offerFromAggregated(aggregated, exact, normalizedIsbn)
    : offerFromCandidate(exact[0], normalizedIsbn)
}

/** For a book that is added to a series: its name there wins over the sources' spelling. */
export function withoutSeries(offer: MetadataOffer): MetadataOffer {
  const values = { ...offer.values }
  const sources = { ...offer.sources }
  delete values.series
  delete sources.series
  return { ...offer, values, sources }
}

/** Fields holding the user's own (or saved) value that the offer would replace. */
export function overwriteConflicts(form: FormState, offer: MetadataOffer): FieldKey[] {
  return FIELDS.map((field) => field.key).filter((key) => {
    const next = offer.values[key]
    const current = form.values[key].trim()
    return next && current && next !== current && !form.filled.has(key)
  })
}

/** Applies an offer, first removing what an earlier offer filled in so two books never get mixed. */
export function applyOffer(
  form: FormState,
  offer: MetadataOffer,
  keep: ReadonlySet<FieldKey> = new Set(),
): FormState {
  const values = { ...form.values }
  const sources = { ...form.sources }
  const filled = new Set<FieldKey>()
  for (const key of form.filled) {
    values[key] = ''
    delete sources[key]
  }
  for (const { key } of FIELDS) {
    const next = offer.values[key]
    if (!next || keep.has(key)) continue
    values[key] = next
    // What comes from the ISBN has no source.
    if (offer.sources[key]) sources[key] = offer.sources[key]
    else delete sources[key]
    filled.add(key)
  }
  return { ...form, values, sources, filled }
}

/** After `applyOffer`: guesses series and category from the offer, if they are still empty. */
export function applyGuesses(
  form: FormState,
  { values: found, sourceTitle = found.title }: MetadataOffer,
  options: BookOptions,
): FormState {
  const about = [found.genres, found.subjects, found.format].flatMap((text) =>
    splitList(text ?? ''),
  )
  // The user's own series can have the kind of book in its name, which the clean title lacks.
  const known = guessSeries({ ...found, title: sourceTitle }, options.series)
  const guesses = {
    series: options.series.includes(known) ? known : guessSeries(found, options.series),
    category: guessCategory({ title: sourceTitle, about }, options.categories),
  }
  const next = { ...form, values: { ...form.values }, filled: new Set(form.filled) }
  for (const key of ['series', 'category'] as const) {
    if (!guesses[key] || form.values[key].trim()) continue
    next.values[key] = guesses[key]
    next.filled.add(key)
  }
  return next
}

export type BuildResult =
  { ok: true; input: BookInput } | { ok: false; field: FieldKey | 'isbn'; error: string }

export function buildBookInput({
  form,
  isbn: isbnInput,
  offer,
  book,
}: {
  form: FormState
  isbn: string
  /** the last applied offer, if any */
  offer: MetadataOffer | null
  /** the book being edited, if any */
  book?: Book
}): BuildResult {
  const { values, sources } = form
  if (!values.title.trim()) return { ok: false, field: 'title', error: 'Title is required.' }

  const isbn = validateIsbn(isbnInput)
  if (isbnInput.trim() && !isbn.valid) {
    const error = `${isbn.validationMessage} Clear it to save without an ISBN.`
    return { ok: false, field: 'isbn', error }
  }
  const pages = values.pageCount.trim()
  const pageCount = pages ? Number(pages) : null
  if (pageCount !== null && !(Number.isInteger(pageCount) && pageCount > 0)) {
    return { ok: false, field: 'pageCount', error: 'Pages must be a positive whole number.' }
  }

  const text = (key: FieldKey) => values[key].trim() || null
  const isbnChanged = !book || book.isbn13 !== isbn.isbn13
  const metadataSources = Object.fromEntries([
    // sources of fields the form does not show (set through the API)
    ...Object.entries(book?.metadataSources ?? {}).filter(([key]) => !(key in values)),
    ...Object.entries(sources).filter(([key]) => values[key as FieldKey].trim()),
  ])
  return {
    ok: true,
    input: {
      ...(isbnChanged && {
        isbn13: isbn.isbn13,
        isbn10: isbn.isbn10,
        barcode: isbnInput.replace(/[^\dXx]/g, '').toUpperCase() || null,
      }),
      title: values.title.trim(),
      category: text('category'),
      tags: addToList(form.tags.items, [form.tags.draft]),
      subtitle: text('subtitle'),
      originalTitle: text('originalTitle'),
      series: text('series'),
      volumeNumber: text('volumeNumber'),
      authors: splitList(values.authors),
      translators: splitList(values.translators),
      publisher: text('publisher'),
      originalPublisher: text('originalPublisher'),
      language: text('language') ?? (book ? null : isbnLanguage(isbn.isbn13)),
      originalLanguage: text('originalLanguage'),
      publicationDate: text('publicationDate'),
      edition: text('edition'),
      format: text('format'),
      pageCount,
      description: text('description'),
      coverImageUrl: text('coverImageUrl'),
      price: text('price')?.replaceAll(',', '') ?? null,
      purchasedOn: text('purchasedOn'),
      genres: splitList(values.genres),
      subjects: splitList(values.subjects),
      country: text('country'),
      metadataSources,
      ...matchInfo(offer, isbn.isbn13, isbnChanged),
    },
  }
}

/** An "exact" match only holds for the ISBN it was found with, not for one typed afterwards. */
function matchInfo(offer: MetadataOffer | null, isbn13: string | null, isbnChanged: boolean) {
  if (!offer) return isbnChanged ? { matchType: 'manual' as const, matchConfidence: null } : {}
  if (isExact(offer.matchType) && offer.isbn13 !== isbn13) {
    return {
      matchType: isbn13 ? ('different_edition' as const) : ('no_isbn' as const),
      matchConfidence: null,
    }
  }
  return { matchType: offer.matchType, matchConfidence: offer.confidence }
}
