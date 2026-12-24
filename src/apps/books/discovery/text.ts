import { validateIsbn } from '../isbn'

export const THAI_SCRIPT = /[฀-๿]/
export const JAPANESE_SCRIPT = /[぀-ヿ一-鿿]/

export function cleanText(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined
  const s = v.replace(/\s+/g, ' ').trim()
  return s.length ? s : undefined
}

export function cleanList(v: unknown): string[] | undefined {
  const arr = Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]
  const out = [...new Set(arr.map(cleanText).filter((x): x is string => !!x))]
  return out.length ? out : undefined
}

/** Normalize any ISBN-ish strings into valid ISBN-13s (invalid ones dropped). */
export function normalizeIsbnList(values: unknown[]): string[] {
  const out = new Set<string>()
  for (const v of values) {
    if (typeof v !== 'string') continue
    const r = validateIsbn(v)
    if (r.valid && r.normalizedIsbn) out.add(r.normalizedIsbn)
  }
  return [...out]
}

export function asIsbn10(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined
  const r = validateIsbn(v)
  return r.valid && r.format === 'ISBN-10' ? (r.isbn10 ?? undefined) : undefined
}
export function asIsbn13(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined
  const r = validateIsbn(v)
  return r.valid && r.format === 'ISBN-13' ? (r.isbn13 ?? undefined) : undefined
}

/** Lowercase, NFKC, strip punctuation & whitespace for comparison. */
export function normKey(s: string): string {
  return s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, '')
}

function bigrams(s: string): Map<string, number> {
  const m = new Map<string, number>()
  for (let i = 0; i < s.length - 1; i++) {
    const b = s.slice(i, i + 2)
    m.set(b, (m.get(b) ?? 0) + 1)
  }
  return m
}

/** Sørensen–Dice on character bigrams; script-agnostic (works for unsegmented Thai). 0..1 */
export function similarity(a?: string, b?: string): number {
  if (!a || !b) return 0
  const x = normKey(a),
    y = normKey(b)
  if (!x || !y) return 0
  if (x === y) return 1
  if (x.length < 2 || y.length < 2) return 0
  const A = bigrams(x),
    B = bigrams(y)
  let inter = 0
  for (const [k, n] of A) inter += Math.min(n, B.get(k) ?? 0)
  return (2 * inter) / (x.length - 1 + (y.length - 1))
}

export function extractVolume(title?: string): string | undefined {
  if (!title) return undefined
  const m = title.match(/(?:เล่ม|vol(?:ume)?\.?|巻|#)\s*(\d{1,4})/i) ?? title.match(/(\d{1,4})\s*巻/)
  return m?.[1] ? String(Number(m[1])) : undefined
}

/** "One Piece 12", "원피스 12권", "海賊王 (12)": the number at the end, for shops that write it like this. */
export function trailingVolume(title: string): string | undefined {
  const m = title.normalize('NFKC').match(/\S[\s(]+(?:第\s*)?(\d{1,3})\s*[권巻卷集冊]?\)?$/)
  return m?.[1] ? String(Number(m[1])) : undefined
}

/** A name as library catalogues write it: "Rowling, J. K. (1965-….)" → "J. K. Rowling". */
export function catalogueName(v: unknown): string | undefined {
  const name = cleanText(v)
    ?.replace(/\s*\([^)]*\)?/g, '')
    .replace(/,?\s*\d{4}\s*-.*$/, '')
    .replace(/[\s,;.]+$/, (end) => (end.startsWith('.') ? '.' : ''))
  const parts = name?.split(/\s*,\s*/).filter(Boolean)
  if (!parts?.length) return undefined
  if (parts.length !== 2) return parts.join(', ')
  // Japanese and Chinese names keep their order.
  return JAPANESE_SCRIPT.test(name!) ? parts.join('') : `${parts[1]} ${parts[0]}`
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

/** "December 24, 1997" -> "1997-12-24", "Dec 1997" -> "1997-12". Unknown notations are kept as given. */
export function normalizeDate(v: unknown): string | undefined {
  const s = cleanText(v)
  if (!s) return undefined
  const iso = (y: string, month: string | number, d?: string) => {
    const m =
      typeof month === 'number' ? month : MONTHS.indexOf(month.slice(0, 3).toLowerCase()) + 1
    return m < 1 ? s : [y, String(m).padStart(2, '0'), ...(d ? [d.padStart(2, '0')] : [])].join('-')
  }
  let m = s.match(/^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?$/)
  if (m) return iso(m[1], Number(m[2]), m[3])
  m = s.match(/^([A-Za-z]{3,9})\.? (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})$/)
  if (m) return iso(m[3], m[1], m[2])
  m = s.match(/^(\d{1,2}) ([A-Za-z]{3,9})\.?,? (\d{4})$/)
  if (m) return iso(m[3], m[2], m[1])
  m = s.match(/^([A-Za-z]{3,9})\.?,? (\d{4})$/)
  return m ? iso(m[2], m[1]) : s
}

const LANG3: Record<string, string> = {
  tha: 'th',
  eng: 'en',
  jpn: 'ja',
  chi: 'zh',
  zho: 'zh',
  kor: 'ko',
  fre: 'fr',
  fra: 'fr',
  ger: 'de',
  deu: 'de',
  spa: 'es',
  ita: 'it',
  pol: 'pl',
  swe: 'sv',
  por: 'pt',
  rus: 'ru',
  dut: 'nl',
  nld: 'nl',
}
export function toIso6391(code?: string): string | undefined {
  if (!code) return undefined
  const c = code.toLowerCase().replace(/^\/languages\//, '')
  if (c.length === 2) return c
  return LANG3[c]
}
