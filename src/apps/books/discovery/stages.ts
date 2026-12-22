/**
 * Discovery stages 3–7: ISBN matching, edition identification, transparent scoring, aggregation.
 * Pure functions: no I/O, deterministic.
 */
import type {
  AggregatedMetadata,
  Candidate,
  EditionType,
  MatchType,
  NormalizedRecord,
  ProviderId,
} from '../types'
import { isbn10To13, isThaiIsbn } from '../isbn'
import { isbnLanguage } from '../language'
import { SOURCE_PRIORITY, type SourceKind } from '../providers/types'
import { extractVolume, JAPANESE_SCRIPT, normKey, similarity, THAI_SCRIPT } from './text'

/* ---------------- Stage 3: ISBN matching ---------------- */

/** A different ISBN is NEVER exact. */
export function matchIsbn(queryIsbn13: string, r: NormalizedRecord): MatchType {
  if (r.isbn13 === queryIsbn13) return 'exact_isbn'
  // matched only through the provider's ISBN-10 form
  if (r.isbn10 && isbn10To13(r.isbn10) === queryIsbn13) return 'isbn_equivalent'
  // listed among the record's other ISBNs (e.g. print + electronic) — still the queried number
  if (r.isbns.includes(queryIsbn13)) return 'exact_isbn'
  if (r.isbn13 || r.isbn10 || r.isbns.length) return 'different_edition'
  return 'no_isbn'
}

/* ---------------- Stage 4: edition identification ---------------- */

export function primaryIsbn(r: NormalizedRecord): string | undefined {
  return r.isbn13 ?? (r.isbn10 ? isbn10To13(r.isbn10) : undefined) ?? r.isbns[0]
}

export interface EditionInfo {
  edition: EditionType
  signals: string[]
  isThai: boolean
}

export function identifyEdition(r: NormalizedRecord): EditionInfo {
  const signals: string[] = []
  const isbn = primaryIsbn(r)
  const thaiIsbn = !!isbn && isThaiIsbn(isbn)
  const isbnLang = isbnLanguage(isbn)
  const jpIsbn = isbnLang === 'ja'
  const enIsbn = isbnLang === 'en'
  const thaiTitle = !!r.title && THAI_SCRIPT.test(r.title)
  const lang = r.language
  if (thaiIsbn) signals.push('Thai ISBN group (978-616/611/974)')
  if (jpIsbn) signals.push('Japanese ISBN group (978-4)')
  if (enIsbn) signals.push('English-language ISBN group (978-0/978-1/979-8)')
  if (isbnLang && !thaiIsbn && !jpIsbn && !enIsbn)
    signals.push(`ISBN group of language: ${isbnLang}`)
  if (lang) signals.push(`language field: ${lang}`)
  if (thaiTitle) signals.push('Thai script in title')
  if (r.translators?.length) signals.push('translator listed')
  if (r.originalTitle) signals.push('original title listed')

  const tags = [...(r.subjects ?? []), ...(r.genres ?? [])].join(' ')
  const translatedTag = /แปล|ญี่ปุ่น|เกาหลี|จีน|translated/i.test(tags)
  const thaiOriginTag = /(นิยาย|การ์ตูน|วรรณกรรม)ไทย/.test(tags)
  if (translatedTag) signals.push('tagged as translated/foreign work')
  if (thaiOriginTag) signals.push('tagged as Thai work')

  // The ISBN is checked first: a Japanese number is a Japanese book, also in a Thai shop.
  const isThai = thaiIsbn || (!jpIsbn && (lang === 'th' || (thaiTitle && !lang)))
  const translated = !!(
    r.translators?.length ||
    r.originalTitle ||
    (r.originalLanguage && r.originalLanguage !== r.language) ||
    translatedTag
  )
  if (isThai) {
    // never guess "original": without evidence either way the edition stays unknown (still Thai)
    const edition: EditionType = translated
      ? 'thai_translation'
      : thaiOriginTag
        ? 'thai_original'
        : 'unknown'
    return { edition, signals, isThai }
  }
  if (jpIsbn || lang === 'ja' || (!lang && r.title && JAPANESE_SCRIPT.test(r.title) && !enIsbn)) {
    return { edition: translated ? 'other_translation' : 'original_japanese', signals, isThai }
  }
  if (enIsbn || lang === 'en')
    return { edition: translated ? 'other_translation' : 'original_english', signals, isThai }
  if (translated) return { edition: 'other_translation', signals, isThai }
  return { edition: 'unknown', signals, isThai }
}

export const isThaiEdition = (e: EditionType) => e === 'thai_translation' || e === 'thai_original'

/* ---------------- Stage 6: scoring ---------------- */

export const WEIGHTS = {
  exactIsbn: 50,
  thaiEdition: 20,
  publisher: 10,
  title: 10,
  author: 5,
  translator: 5,
} as const
const IMPORTANT_FIELDS: (keyof NormalizedRecord)[] = [
  'title',
  'authors',
  'publisher',
  'publicationDate',
  'language',
  'pageCount',
  'coverImageUrl',
  'description',
]

/** Reference values the candidate is compared against (consensus of exact matches, or the title query). */
export interface Reference {
  title?: string
  volume?: string
  publisher?: string
  authors?: string[]
  translators?: string[]
  source: 'exact_consensus' | 'title_query'
}

function anyNameMatch(a?: string[], b?: string[]): boolean {
  if (!a?.length || !b?.length) return false
  return a.some((x) =>
    b.some(
      (y) =>
        similarity(x, y) >= 0.6 ||
        normKey(x).includes(normKey(y)) ||
        normKey(y).includes(normKey(x)),
    ),
  )
}

function missingFields(r: NormalizedRecord, edition: EditionType): string[] {
  const miss = IMPORTANT_FIELDS.filter((f) => {
    const v = r[f]
    return v === undefined || (Array.isArray(v) && v.length === 0)
  }).map(String)
  if (!r.isbn13 && !r.isbn10) miss.unshift('isbn')
  if (edition === 'thai_translation' && !r.translators?.length) miss.push('translators')
  return miss
}

export interface ScoreInput {
  record: NormalizedRecord
  matchType: MatchType
  edition: EditionInfo
  reference?: Reference
  /** title search only: request ISBN (comparison only) */
  queryIsbn13?: string
}

export function scoreCandidate(
  inp: ScoreInput,
): Pick<Candidate, 'score' | 'confidence' | 'reasons' | 'missingFields'> {
  const { record: r, matchType, edition, reference: ref } = inp
  const reasons: string[] = []
  let score = 0

  if (matchType === 'exact_isbn') {
    score += WEIGHTS.exactIsbn
    reasons.push(`+${WEIGHTS.exactIsbn} exact ISBN match`)
  } else if (matchType === 'isbn_equivalent') {
    score += WEIGHTS.exactIsbn
    reasons.push(`+${WEIGHTS.exactIsbn} ISBN-10/13 equivalent of the queried ISBN`)
  } else if (matchType === 'different_edition' || matchType === 'related_edition')
    reasons.push('0 ISBN differs from the queried ISBN (different edition)')
  else if (matchType === 'no_isbn') reasons.push('0 record has no ISBN')
  else if (matchType === 'title_only') {
    reasons.push('0 found by title search only (not ISBN-verified)')
    if (inp.queryIsbn13) {
      const m = matchIsbn(inp.queryIsbn13, r)
      if (m === 'exact_isbn' || m === 'isbn_equivalent')
        reasons.push('note: record ISBN equals the ISBN you entered — prefer an ISBN search')
      else if (m === 'different_edition')
        reasons.push('note: record ISBN differs from the ISBN you entered')
    }
  }

  if (edition.isThai || isThaiEdition(edition.edition)) {
    score += WEIGHTS.thaiEdition
    reasons.push(
      `+${WEIGHTS.thaiEdition} Thai edition (${edition.signals.filter((s) => /Thai|language|translat/.test(s)).join(', ') || edition.edition})`,
    )
  }

  if (ref) {
    // Title (with volume guard)
    const vr = extractVolume(r.title) ?? r.volumeNumber
    const volumeConflict = !!(ref.volume && vr && ref.volume !== vr)
    const sim = similarity(r.title, ref.title)
    if (volumeConflict) reasons.push(`0 title: volume ${vr} ≠ ${ref.volume}`)
    else if (r.title && (sim >= 0.5 || (ref.source === 'exact_consensus' && !ref.title))) {
      score += WEIGHTS.title
      reasons.push(
        `+${WEIGHTS.title} title ${ref.title ? `similar (${sim.toFixed(2)})` : 'present'}`,
      )
    } else if (r.title && ref.title) reasons.push(`0 title dissimilar (${sim.toFixed(2)})`)

    if (
      r.publisher &&
      (!ref.publisher ||
        similarity(r.publisher, ref.publisher) >= 0.6 ||
        normKey(ref.publisher).includes(normKey(r.publisher)) ||
        normKey(r.publisher).includes(normKey(ref.publisher)))
    ) {
      if (ref.publisher || ref.source === 'exact_consensus') {
        score += WEIGHTS.publisher
        reasons.push(`+${WEIGHTS.publisher} publisher ${ref.publisher ? 'agrees' : 'present'}`)
      }
    } else if (r.publisher && ref.publisher) reasons.push('0 publisher differs')

    if (
      r.authors?.length &&
      (!ref.authors?.length
        ? ref.source === 'exact_consensus'
        : anyNameMatch(r.authors, ref.authors))
    ) {
      score += WEIGHTS.author
      reasons.push(`+${WEIGHTS.author} author ${ref.authors?.length ? 'agrees' : 'present'}`)
    }
    if (
      r.translators?.length &&
      (!ref.translators?.length
        ? ref.source === 'exact_consensus'
        : anyNameMatch(r.translators, ref.translators))
    ) {
      score += WEIGHTS.translator
      reasons.push(
        `+${WEIGHTS.translator} translator ${ref.translators?.length ? 'agrees' : 'present'}`,
      )
    }
  }

  score = Math.min(100, score)
  let confidence: Candidate['confidence']
  if (matchType === 'exact_isbn' || matchType === 'isbn_equivalent') {
    confidence = score >= 70 ? 'high' : score >= 50 ? 'medium' : 'low'
  } else if (matchType === 'title_only' || matchType === 'no_isbn') {
    confidence = score >= 40 ? 'medium' : 'low'
  } else {
    // conflicting ISBN: capped low regardless of title similarity
    score = Math.min(score, 30)
    confidence = 'low'
    reasons.push('capped: ISBN conflicts with the queried ISBN')
  }
  return { score, confidence, reasons, missingFields: missingFields(r, edition.edition) }
}

/* ---------------- conflicts & reference ---------------- */

const CONFLICT_FIELDS: (keyof NormalizedRecord)[] = [
  'title',
  'publisher',
  'authors',
  'translators',
  'publicationDate',
  'pageCount',
  'language',
  'originalTitle',
  'format',
]

function fieldString(v: unknown): string | undefined {
  if (v === undefined || v === null) return undefined
  if (Array.isArray(v)) return v.length ? v.join(', ') : undefined
  return String(v)
}

function sameValue(field: keyof NormalizedRecord, a: string, b: string): boolean {
  if (normKey(a) === normKey(b)) return true
  if (field === 'publisher' || field === 'authors' || field === 'translators') {
    return normKey(a).includes(normKey(b)) || normKey(b).includes(normKey(a))
  }
  // "1997" and "1997-12-24" agree: one is just less precise
  if (field === 'publicationDate') return a.startsWith(b) || b.startsWith(a)
  return false
}

export function findConflicts(records: NormalizedRecord[]): Candidate['conflicts'] {
  const out: Candidate['conflicts'] = []
  for (const field of CONFLICT_FIELDS) {
    const vals: { value: string; providerId: ProviderId }[] = []
    for (const r of records) {
      const v = fieldString(r[field])
      if (v) vals.push({ value: v, providerId: r.providerId })
    }
    const distinct: typeof vals = []
    for (const v of vals)
      if (!distinct.some((d) => sameValue(field, d.value, v.value))) distinct.push(v)
    if (distinct.length > 1) out.push({ field, values: vals })
  }
  return out
}

export function buildReference(
  exact: NormalizedRecord[],
  priorityOf: (id: ProviderId) => number,
): Reference | undefined {
  if (!exact.length) return undefined
  const sorted = [...exact].sort((a, b) => priorityOf(a.providerId) - priorityOf(b.providerId))
  const pick = <K extends keyof NormalizedRecord>(k: K) =>
    sorted.find((r) => r[k] !== undefined)?.[k]
  const title = pick('title') as string | undefined
  return {
    title,
    volume: (pick('volumeNumber') as string | undefined) ?? extractVolume(title),
    publisher: pick('publisher') as string | undefined,
    authors: pick('authors') as string[] | undefined,
    translators: pick('translators') as string[] | undefined,
    source: 'exact_consensus',
  }
}

/* ---------------- Stage 7: aggregation ---------------- */

const AGG_SKIP = new Set<keyof NormalizedRecord>([
  'providerId',
  'providerName',
  'providerUrl',
  'isbns',
])

export function aggregate(
  candidates: Candidate[],
  sourceKindOf: (id: ProviderId) => SourceKind,
): AggregatedMetadata | null {
  const usable = candidates.filter(
    (c) => c.matchType === 'exact_isbn' || c.matchType === 'isbn_equivalent',
  )
  if (!usable.length) return null
  // publisher > Thai bookstore > national library > international; ties by score
  const ordered = [...usable].sort(
    (a, b) =>
      SOURCE_PRIORITY[sourceKindOf(a.record.providerId)] -
        SOURCE_PRIORITY[sourceKindOf(b.record.providerId)] || b.score - a.score,
  )
  const fields: AggregatedMetadata['fields'] = {}
  const keys = new Set<keyof NormalizedRecord>()
  for (const c of ordered)
    for (const k of Object.keys(c.record) as (keyof NormalizedRecord)[]) keys.add(k)
  for (const k of keys) {
    if (AGG_SKIP.has(k)) continue
    const src = ordered.find((c) => {
      const v = c.record[k]
      return v !== undefined && !(Array.isArray(v) && !v.length)
    })
    if (src)
      fields[k] = {
        value: src.record[k],
        providerId: src.record.providerId,
        providerName: src.record.providerName,
      }
  }
  const isbns = [...new Set(ordered.flatMap((c) => c.record.isbns))]
  if (isbns.length)
    fields.isbns = {
      value: isbns,
      providerId: ordered[0]!.record.providerId,
      providerName: ordered[0]!.record.providerName,
    }
  const conflicts = findConflicts(ordered.map((c) => c.record))
  const missingFields = IMPORTANT_FIELDS.filter((f) => !fields[f]).map(String)
  return {
    fields,
    conflicts,
    missingFields,
    sourceProviders: [...new Set(ordered.map((c) => c.record.providerId))],
  }
}
