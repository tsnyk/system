/** What the PDF and the spreadsheet readers have in common: column names and the raw result. */
import type { Bank, Day } from '../types'
import type { Period } from './dates'
import { parseMoney, signedSatang, type ParsedMoney } from './money'
import { labelKey } from './text'

export interface RawRow {
  /** for warnings, e.g. "page 2" or "line 14" */
  where: string
  date: Day
  time: string | null
  /** satang, never negative */
  amount: number
  /** as printed (own column, +/-, DR/CR); null: only the balance or the wording can tell */
  sign: 1 | -1 | null
  /** the amount comes from one column for both directions */
  shared: boolean
  /** the next row was printed on the same line: a deposit and a withdrawal at once */
  joined: boolean
  /** right edge of the amount in a shared in/out column, whose two halves align apart */
  edge: number | null
  balance: number | null
  type: string | null
  description: string
  channel: string | null
}

/** Printed figures that are compared with the rows. `at`: number of rows read before it. */
export interface RawStatement {
  rows: RawRow[]
  carried: { at: number; satang: number; where: string }[]
  closing: number[]
  totals: { direction: 1 | -1; count: number | null; satang: number | null }[]
  /** text outside the table, and the column headings */
  frame: string
  headings: string
  period: Period | null
  bank: Bank
  problems: string[]
  /** columns were worked out without headings: only trust them when the balances agree */
  guessed: boolean
}

export type Role =
  | 'date'
  | 'time'
  | 'type'
  | 'description'
  | 'channel'
  | 'branch'
  | 'out'
  | 'in'
  | 'amount'
  | 'balance'
export const MONEY_ROLES: ReadonlySet<Role> = new Set(['out', 'in', 'amount', 'balance'])

const OUT = /ถอน|withdraw|debit|เงนออก|เดบต|หกบญช|moneyout|paidout|รายจาย/
const IN = /ฝาก|deposit|credit|เงนเขา|เครดต|moneyin|paidin|รายรบ/

// Keys as labelKey() returns them, i.e. without Thai marks: "วันที่" = "วนท".
const ROLES: [Role, (key: string) => boolean][] = [
  ['balance', (k) => /คงเหลอ|balance/.test(k)],
  ['amount', (k) => OUT.test(k) && IN.test(k)],
  ['out', (k) => OUT.test(k)],
  ['in', (k) => IN.test(k)],
  ['amount', (k) => /จานวนเงน|amount/.test(k)],
  ['time', (k) => /^เวลา|^time|^trntime|^transactiontime/.test(k)],
  ['date', (k) => /^วนท|^วนเดอนป|date/.test(k)],
  ['channel', (k) => /ชองทาง|channel|^via$/.test(k)],
  ['branch', (k) => /สาขา|branch|teller/.test(k)],
  [
    'description',
    (k) =>
      /รายละเอยด|คาอธบาย|หมายเหต|บนทก|detail|description|note|particular|memo|remark|cheque|chq/.test(
        k,
      ),
  ],
  ['type', (k) => /รายการ|ประเภท|ธรกรรม|รหส|transaction|type|code/.test(k)],
]

export function headingRole(text: string): Role | null {
  if (text.length > 60 || /\d{2}/.test(text)) return null
  const key = labelKey(text)
  if (key.length < 2 || key.length > 34) return null
  return ROLES.find(([, matches]) => matches(key))?.[0] ?? null
}

/** Enough to be the heading line of a statement table. */
export function isHeading(roles: ReadonlySet<Role>): boolean {
  return roles.has('date') && roles.size >= 3 && [...roles].some((role) => MONEY_ROLES.has(role))
}

/** "Descriptions | … | Details": when both exist, the first says what kind of transaction it is. */
export function splitDescriptions(roles: (Role | null)[]): (Role | null)[] {
  const first = roles.indexOf('description')
  if (roles.includes('type') || first < 0 || first === roles.lastIndexOf('description'))
    return roles
  return roles.map((role, i) => (i === first ? 'type' : role))
}

/** Turns the figures of the in/out/amount columns into rows; a line can hold both directions. */
export function toAmounts(
  figures: Partial<Record<'out' | 'in' | 'amount', ParsedMoney>>,
): Pick<RawRow, 'amount' | 'sign' | 'shared' | 'joined'>[] {
  const { amount } = figures
  const out = figures.out?.satang ? figures.out : undefined
  const into = figures.in?.satang ? figures.in : undefined
  const both: Pick<RawRow, 'amount' | 'sign' | 'shared' | 'joined'>[] = []
  // a minus in the deposit column takes a deposit back; in the withdrawal column it is decoration
  if (into)
    both.push({
      amount: into.satang,
      sign: into.sign === -1 ? -1 : 1,
      shared: false,
      joined: !!out,
    })
  if (out) both.push({ amount: out.satang, sign: -1, shared: false, joined: false })
  if (both.length) return both
  if (amount) return [{ amount: amount.satang, sign: amount.sign, shared: true, joined: false }]
  return figures.out || figures.in ? [{ amount: 0, sign: null, shared: false, joined: false }] : []
}

/* ---------------- Text around the table ---------------- */

const FIGURE = '[+-]?\\(?\\d[\\d,]*\\.\\d{2}\\)?-?'
export const CARRIED_IN =
  /ยก ?มา|brought forward|balance forward|beginning balance|opening balance|previous balance|(?<![a-z])b\/f(?![a-z])/i
export const CARRIED_OUT =
  /ยก ?ไป|carried forward|ending balance|closing balance|(?<![a-z])c\/f(?![a-z])/i
const AFTER_FIGURE = new RegExp(`^[^\\d]{0,60}?(${FIGURE})`)

const TOTAL_TAIL = `[^\\d]{0,30}(?:(\\d{1,6})(?![\\d,.])[^\\d]{0,20})?(${FIGURE})?`
const TOTALS: [1 | -1, RegExp][] = [
  [
    -1,
    new RegExp(
      `(?:total (?:no\\.? of |number of )?(?:amounts? )?\\(?(?:withdrawal|debit)s?\\)?|(?:ยอด)?รวม(?:ยอด|เงิน|รายการ|จำนวน)* ?ถอน(?:เงิน)?|(?:รายการ)?ถอน(?:เงิน)? ?ทั้งหมด)${TOTAL_TAIL}`,
      'gi',
    ),
  ],
  [
    1,
    new RegExp(
      `(?:total (?:no\\.? of |number of )?(?:amounts? )?\\(?(?:deposit|credit)s?\\)?|(?:ยอด)?รวม(?:ยอด|เงิน|รายการ|จำนวน)* ?ฝาก(?:เงิน)?|(?:รายการ)?ฝาก(?:เงิน)? ?ทั้งหมด)${TOTAL_TAIL}`,
      'gi',
    ),
  ],
]
const TOTAL_ITEMS = /total items\D{0,20}(\d{1,6})\s+(\d{1,6})(?![\d,.])/i

function figureAfter(text: string, label: RegExp): number | null {
  const m = label.exec(text)
  const figure = m && AFTER_FIGURE.exec(text.slice(m.index + m[0].length))
  const money = figure && parseMoney(figure[1]!, true)
  return money ? signedSatang(money) : null
}

/** Reads opening/closing balances and totals from a line that is not a transaction. */
export function readSummary(line: string, where: string, statement: RawStatement): boolean {
  let found = false
  const opening = figureAfter(line, CARRIED_IN)
  if (opening !== null) {
    statement.carried.push({ at: statement.rows.length, satang: opening, where })
    found = true
  }
  const closing = figureAfter(line, CARRIED_OUT)
  if (closing !== null) {
    statement.closing.push(closing)
    found = true
  }
  const items = TOTAL_ITEMS.exec(line)
  if (items) {
    statement.totals.push(
      { direction: -1, count: Number(items[1]), satang: null },
      { direction: 1, count: Number(items[2]), satang: null },
    )
    return true
  }
  for (const [direction, pattern] of TOTALS) {
    for (const m of line.matchAll(pattern)) {
      const money = m[2] ? parseMoney(m[2], true) : null
      if (!m[1] && !money) continue
      statement.totals.push({
        direction,
        count: m[1] ? Number(m[1]) : null,
        satang: money && money.satang,
      })
      found = true
    }
  }
  return found
}

const BANK_NAMES: [Bank, RegExp][] = [
  ['kbank', /kasikorn|kbank|k plus|กสิกร/i],
  ['ktb', /krung ?thai|กรุงไทย/i],
  ['scb', /siam commercial|\bscb\b|ไทยพาณิชย์/i],
  ['bbl', /bangkok bank|ธนาคารกรุงเทพ|bualuang|\bbbl\b/i],
  ['bay', /krungsri|bank of ayudhya|กรุงศรี/i],
  ['ttb', /\bttb\b|tmbthanachart|ทหารไทย|ธนชาต/i],
  ['gsb', /government savings|ออมสิน|\bmymo\b|\bgsb\b/i],
]

/** The first bank named wins: the issuer stands above everything else. */
export function findBank(...texts: string[]): Bank {
  for (const text of texts) {
    const hits = BANK_NAMES.map(([bank, name]) => ({ bank, at: text.search(name) }))
      .filter((hit) => hit.at >= 0)
      .sort((a, b) => a.at - b.at)
    if (hits[0]) return hits[0].bank
  }
  return 'other'
}

const ACCOUNT_LABEL =
  /(?:เลข ?ที่ ?บัญชี(?:เงินฝาก)?|หมายเลขบัญชี|account ?(?:number|no)\b|a\/c ?(?:number|no)\b)[^\dx*]{0,40}([\dx*][\dx*-]{6,18}[\dx*])(?![\dx*])/gi
const ACCOUNT_SHAPE = /(?<![\d-])(?:\d{3}-\d-\d{5}-\d|\d{3}-\d{6}-\d)(?![\d-])/g

/** Last four digits of every account the statement is about; '' when masked. */
export function findAccounts(frame: string): string[] {
  const labelled = [...frame.matchAll(ACCOUNT_LABEL)].map((m) => m[1]!)
  const numbers = labelled.length ? labelled : (frame.match(ACCOUNT_SHAPE) ?? [])
  const last4 = numbers.map((n) => /\d{4}$/.exec(n.replace(/-/g, ''))?.[0] ?? '')
  return [...new Set(last4)]
}

export function findCurrency(frame: string): string {
  const code = /(?:currency|สกุลเงิน)[^A-Za-z]{0,10}([A-Z]{3})\b/i.exec(frame)?.[1]?.toUpperCase()
  return code && /^(?:USD|EUR|JPY|GBP|SGD|CNY|HKD|AUD|CHF|CAD|NZD|KRW|TWD|MYR)$/.test(code)
    ? code
    : 'THB'
}
