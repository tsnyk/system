/** Reads the transaction table of a CSV file or worksheet, where every value has its own column. */
import { findPeriod, takeDate, takeTime } from './dates'
import { LIMITS, tooManyRows } from './errors'
import { parseMoney, signedSatang, type ParsedMoney } from './money'
import {
  CARRIED_IN,
  CARRIED_OUT,
  findBank,
  headingRole,
  isHeading,
  readSummary,
  splitDescriptions,
  toAmounts,
  type RawStatement,
  type Role,
} from './table'
import { joinText, normalizeText } from './text'

const DIRECTION =
  /^(?:(dr|debit|withdrawal|out|ถอน.*|.*ออก|เดบิต)|(cr|credit|deposit|in|ฝาก.*|.*เข้า|เครดิต))\.?$/i

/** `null`: there is no heading line with a date and an amount. */
export function readSheetTable(sheet: string[][], now = new Date()): RawStatement | null {
  const cells = sheet.map((row) => row.map(normalizeText))
  let roles: (Role | null)[] | null = null
  const start = cells.findIndex((row) => {
    const found = splitDescriptions(row.map(headingRole))
    if (!isHeading(new Set(found.filter((role) => role !== null)))) return false
    roles = found
    return true
  })
  if (!roles) return null
  const columns: (Role | null)[] = roles

  const frame = cells.slice(0, start).map(joinText).join('\n')
  const statement: RawStatement = {
    rows: [],
    carried: [],
    closing: [],
    totals: [],
    frame,
    headings: joinText(cells[start]!),
    period: findPeriod(frame, now),
    bank: 'other',
    problems: [],
    guessed: false,
  }
  cells.slice(0, start).forEach((row) => readSummary(joinText(row), 'the top', statement))

  // "Amount" next to a "Debit/Credit" column: that one only names the direction
  const shared = columns.flatMap((role, i) => (role === 'amount' ? [i] : []))
  const directionColumn =
    shared.length > 1
      ? shared.find((i) => cells.slice(start + 1).some((row) => DIRECTION.test(row[i] ?? '')))
      : undefined
  const at = (role: Role) => columns.findIndex((r, i) => r === role && i !== directionColumn)
  const dateAt = at('date')
  const outside: string[] = []

  cells.slice(start + 1).forEach((row, i) => {
    const line = joinText(row)
    if (!line) return
    const where = `line ${start + i + 2}`
    const value = (role: Role) => row[at(role)] ?? ''
    const all = (role: Role) =>
      joinText(
        row.filter((cell, n) => columns[n] === role && n !== directionColumn && cell !== '-'),
      )
    const read = (role: Role): ParsedMoney | undefined =>
      parseMoney(value(role), false) ?? undefined
    const figures = { out: read('out'), in: read('in'), amount: read('amount') }
    const unreadable = (['out', 'in', 'amount', 'balance'] as const).some(
      (role) => /\d/.test(value(role)) && !read(role),
    )
    const balance = read('balance')
    const date = takeDate(row[dateAt] ?? '', statement.period, now)

    if (!date) {
      if (
        line === statement.headings ||
        isHeading(new Set(row.map(headingRole).filter((r) => r !== null)))
      )
        return
      if (readSummary(line, where, statement) || CARRIED_IN.test(line) || CARRIED_OUT.test(line))
        return
      outside.push(line)
      if (figures.out || figures.in || figures.amount || unreadable)
        statement.problems.push(`The row on ${where} has no readable date and was skipped.`)
      return
    }
    const amounts = toAmounts(figures)
    const empty = amounts.every((part) => part.amount === 0)
    if (empty && balance && CARRIED_IN.test(line)) {
      statement.carried.push({ at: statement.rows.length, satang: signedSatang(balance), where })
      return
    }
    if (empty && balance && CARRIED_OUT.test(line)) {
      statement.closing.push(signedSatang(balance))
      return
    }
    if (!date.day || !amounts.length || unreadable) {
      const what = !date.day ? 'a date that does not exist' : 'no readable amount'
      statement.problems.push(`The row on ${where} has ${what} and was skipped.`)
      return
    }
    if (statement.rows.length >= LIMITS.rows) throw tooManyRows()
    const word = directionColumn === undefined ? null : DIRECTION.exec(row[directionColumn] ?? '')
    const time = takeTime(value('time'))?.time ?? takeTime(date.rest)?.time ?? null
    amounts.forEach((part, n) => {
      statement.rows.push({
        where,
        date: date.day!,
        time,
        ...part,
        sign: word ? (word[1] ? -1 : 1) : part.sign,
        edge: null,
        balance: n === amounts.length - 1 && balance ? signedSatang(balance) : null,
        type: all('type') || null,
        description: all('description'),
        channel: all('channel') || all('branch') || null,
      })
    })
  })
  statement.bank = findBank(frame, outside.join('\n'))
  return statement
}
