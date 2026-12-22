import type { Day } from '../types'

/** First and last day printed on the statement; settles the era of two-digit years. */
export interface Period {
  from: Day
  to: Day
}

const THAI_MONTHS = [
  ['มค', 'มกราคม'],
  ['กพ', 'กุมภาพันธ์'],
  ['มีค', 'มีนาคม'],
  ['เมย', 'เมษายน'],
  ['พค', 'พฤษภาคม'],
  ['มิย', 'มิถุนายน'],
  ['กค', 'กรกฎาคม'],
  ['สค', 'สิงหาคม'],
  ['กย', 'กันยายน'],
  ['ตค', 'ตุลาคม'],
  ['พย', 'พฤศจิกายน'],
  ['ธค', 'ธันวาคม'],
]
const ENGLISH_MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ')

// "ม.ค." or "มกราคม"; "Jan" or "January"
const MONTH =
  '(?:เ?[ก-ฮ][\\u0E31-\\u0E3A\\u0E40-\\u0E4E]?\\. ?[ก-ฮ]\\.?|[ก-ฮเแโไใ][ก-๎]{2,12}|[A-Za-z]{3,9}\\.?)'
const SHAPE = [
  '(\\d{4})-(\\d{1,2})-(\\d{1,2})',
  '(\\d{1,2})([/.-])(\\d{1,2})\\5(\\d{4}|\\d{2})',
  `(\\d{1,2})[ /.-]?(${MONTH})[ /.-]?(\\d{4}|\\d{2})`,
].join('|')
const LEADING_DATE = new RegExp(`^(?:${SHAPE})(?![\\d/])`)
const RANGE = new RegExp(
  `(?<![\\d/-])(${SHAPE.replace(/\\5/g, '[/.-]').replace(/\((?!\?)/g, '(?:')})` +
    ` ?(?:-|ถึง|to|until)(?: ?วันที่)? ?` +
    `(${SHAPE.replace(/\\5/g, '[/.-]').replace(/\((?!\?)/g, '(?:')})(?![\\d/])`,
  'gi',
)
const LEADING_TIME =
  /^([01]?\d|2[0-3])(?::|\.(?=\d\d ?น))([0-5]\d)(?::[0-5]\d(?:\.\d+)?)?(?: ?น\.?)?(?![\d:.,])/

function monthNumber(name: string): number {
  const thai = name.replace(/[. ]/g, '')
  const index = THAI_MONTHS.findIndex((names) => names.includes(thai))
  return index >= 0 ? index + 1 : ENGLISH_MONTHS.indexOf(thai.slice(0, 3).toLowerCase()) + 1
}

function toDay(year: number, month: number, day: number): Day | null {
  const date = new Date(Date.UTC(year, month - 1, day))
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

/**
 * Buddhist years are 543 ahead: 2569 = 2026. Two digits can be either ("69" or "26"): the reading
 * inside the printed period wins, otherwise the Gregorian one unless it lies in the future.
 */
function resolve(
  year: string,
  month: number,
  day: number,
  period: Period | null,
  now: Date,
): Day | null {
  const n = Number(year)
  if (year.length === 4) {
    const gregorian = n >= 2400 ? n - 543 : n
    return gregorian < 1950 || gregorian > 2150 ? null : toDay(gregorian, month, day)
  }
  const gregorian = toDay(2000 + n, month, day)
  const buddhist = toDay(1957 + n, month, day)
  if (period) {
    const inside = [gregorian, buddhist].find((d) => d && d >= period.from && d <= period.to)
    if (inside) return inside
  }
  return 2000 + n <= now.getUTCFullYear() + 1 ? gregorian : buddhist
}

export interface LeadingDate {
  /** null: looks like a date but does not exist, e.g. 31/02/2026 */
  day: Day | null
  /** what follows the date */
  rest: string
}

/** Reads a date at the start of the text; null if there is none. */
export function takeDate(
  text: string,
  period: Period | null = null,
  now = new Date(),
): LeadingDate | null {
  const m = LEADING_DATE.exec(text)
  if (!m) return null
  const rest = text.slice(m[0].length).trimStart()
  if (m[1]) return { day: resolve(m[1], Number(m[2]), Number(m[3]), period, now), rest }
  if (m[4]) return { day: resolve(m[7]!, Number(m[6]), Number(m[4]), period, now), rest }
  const month = monthNumber(m[9]!)
  if (!month) return null
  return { day: resolve(m[10]!, month, Number(m[8]), period, now), rest }
}

/** Reads HH:MM(:SS) at the start of the text. */
export function takeTime(text: string): { time: string; rest: string } | null {
  const m = LEADING_TIME.exec(text)
  if (!m) return null
  return { time: `${m[1]!.padStart(2, '0')}:${m[2]}`, rest: text.slice(m[0].length).trimStart() }
}

/** "01/12/2026 - 31/12/2026", "1 ธ.ค. 69 ถึง 31 ธ.ค. 69" */
export function findPeriod(text: string, now = new Date()): Period | null {
  for (const m of text.matchAll(RANGE)) {
    const from = takeDate(m[1]!, null, now)?.day
    const to = takeDate(m[2]!, null, now)?.day
    if (from && to && from <= to) return { from, to }
  }
  return null
}
