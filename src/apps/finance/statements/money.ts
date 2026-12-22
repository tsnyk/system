import type { Money } from '../types'

/** Amounts are whole satang (1/100 of the currency) everywhere in this folder. */
export interface ParsedMoney {
  satang: number
  /** a printed sign, bracket or DR/CR; null when the figure is bare */
  sign: 1 | -1 | null
}

const MONEY =
  /^(?:(\()|([+-]))? ?(?:฿|THB)? ?([+-])?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))? ?(?:(\))|([+-]))? ?(?:฿|THB|บาท|Baht)? ?(DR|CR)?\.?$/i

/** Up to 9,999,999,999.99: sums of a whole statement stay exact integers. */
const MAX_DIGITS = 10

/** `strict`: exactly two decimals, as printed statements have; keeps reference numbers out. */
export function parseMoney(text: string, strict: boolean): ParsedMoney | null {
  if (text.length > 40) return null
  const m = MONEY.exec(text)
  if (!m || (strict && m[5]?.length !== 2) || !m[1] !== !m[6]) return null
  const baht = m[4]!.replace(/,/g, '').replace(/^0+(?=\d)/, '')
  if (baht.length > MAX_DIGITS) return null
  const satang = Number(baht) * 100 + Number((m[5] ?? '').padEnd(2, '0'))
  const mark = m[2] ?? m[3] ?? m[7]
  const drcr = m[8]?.toUpperCase()
  const sign = m[1] || mark === '-' || drcr === 'DR' ? -1 : mark === '+' || drcr === 'CR' ? 1 : null
  return { satang, sign }
}

export function signedSatang(money: ParsedMoney): number {
  return money.sign === -1 ? -money.satang || 0 : money.satang
}

export function toMoney(satang: number): Money {
  const abs = Math.abs(satang)
  return `${satang < 0 ? '-' : ''}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`
}

/** For warnings: "1,234.50". */
export function showMoney(satang: number): string {
  return toMoney(satang).replace(/\B(?=(\d{3})+\.)/g, ',')
}
