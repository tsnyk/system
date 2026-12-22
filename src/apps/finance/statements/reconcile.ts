/** Puts the rows in order, settles every sign with the running balance and reports what differs. */
import type { ParsedStatement } from '../types'
import { LIMITS, StatementError, tooManyRows } from './errors'
import { showMoney, toMoney } from './money'
import { findAccounts, findCurrency, type RawRow, type RawStatement } from './table'

/** Does the balance move by exactly the amount between these rows? */
function follows(before: number | null, row: RawRow): boolean {
  return before !== null && row.balance !== null && Math.abs(row.balance - before) === row.amount
}

function score(rows: RawRow[], before: number | null = null): number {
  let hits = 0
  for (const row of rows) {
    if (follows(before, row)) hits++
    before = row.balance
  }
  return hits
}

/** A deposit and withdrawal from one printed line stay together when the order is turned. */
function turned(rows: RawRow[]): RawRow[] {
  const lines: RawRow[][] = []
  for (const row of rows) {
    const last = lines.at(-1)
    if (last?.at(-1)?.joined) last.push(row)
    else lines.push([row])
  }
  return lines.reverse().flat()
}

function isNewestFirst(rows: RawRow[]): boolean {
  let falling = 0
  let rising = 0
  for (let i = 1; i < rows.length; i++) {
    if (rows[i]!.date < rows[i - 1]!.date) falling++
    if (rows[i]!.date > rows[i - 1]!.date) rising++
  }
  if (falling !== rising) return falling > rising
  const forward = score(rows)
  const backward = score(turned(rows))
  if (forward !== backward) return backward > forward
  const first = rows[0]!
  const last = rows.at(-1)!
  return first.date === last.date && !!first.time && !!last.time && first.time > last.time
}

/** Days can be newest first while the rows of a day are not (and the reverse). */
function orderDays(rows: RawRow[], opening: number | null): RawRow[] {
  const ordered: RawRow[] = []
  let before = opening
  for (let i = 0; i < rows.length;) {
    let end = i
    while (end < rows.length && rows[end]!.date === rows[i]!.date) end++
    let day = rows.slice(i, end)
    if (day.length > 1) {
      const other = turned(day)
      if (score(other, before) > score(day, before)) day = other
    }
    for (const row of day) ordered.push(row)
    before = day.at(-1)!.balance
    i = end
  }
  return ordered
}

/* ---------------- Signs from wording ---------------- */

const SURELY_IN =
  /รับ ?โอน|โอน(?:เงิน)?เข้า|เงิน(?:โอน)?เข้า|รับเงิน|คืนเงิน|เงินคืน|รับดอกเบี้ย|เงินเดือน|transfer (?:deposit|in)\b|received|refund|salary|payroll|cash ?back|interest (?:deposit|paid)/i
const PROBABLY_IN = /ฝาก|ดอกเบี้ย|deposit|interest|credit(?! card)/i
const PROBABLY_OUT =
  /ถอน|โอน|เงินออก|ช[ำา]+ระ|จ่าย|ซื้อ|หัก|ค่าธรรมเนียม|ภาษี|withdraw|payment|transfer|purchase|debit|\bfee\b|\btax\b|paid/i

export function signFromWords(text: string | null): 1 | -1 | null {
  if (!text) return null
  if (SURELY_IN.test(text)) return 1
  const into = PROBABLY_IN.test(text)
  const out = PROBABLY_OUT.test(text)
  return into === out ? null : into ? 1 : -1
}

/** In a shared in/out column withdrawals end further left; the edge between them, if clear. */
function splitEdge(rows: { edge: number | null; sign: number }[]): number | null {
  const out = rows.filter((r) => r.edge !== null && r.sign < 0).map((r) => r.edge!)
  const into = rows.filter((r) => r.edge !== null && r.sign > 0).map((r) => r.edge!)
  if (!out.length || !into.length) return null
  const left = out.reduce((a, b) => Math.max(a, b))
  const right = into.reduce((a, b) => Math.min(a, b))
  return right - left > 5 ? (left + right) / 2 : null
}

/* ---------------- Result ---------------- */

export function reconcile(raw: RawStatement): ParsedStatement {
  if (raw.rows.length > LIMITS.rows) throw tooManyRows()
  if (!raw.rows.length)
    throw new StatementError(
      'unreadable',
      raw.problems.length
        ? 'The transaction table was found, but none of its rows could be read.'
        : 'No transactions were found in this statement.',
    )
  const warnings = [...raw.problems]

  const newestFirst = isNewestFirst(raw.rows)
  const openingAt = newestFirst ? raw.rows.length : 0
  let opening = raw.carried.find((c) => c.at === openingAt)?.satang ?? null
  // newest first, but the opening balance stands above the table
  if (opening === null && newestFirst) opening = raw.carried.find((c) => c.at === 0)?.satang ?? null
  if (!newestFirst)
    for (const { at, satang, where } of raw.carried) {
      const before = raw.rows[at - 1]?.balance
      if (before != null && before !== satang)
        warnings.push(
          `The balance brought forward on ${where} (${showMoney(satang)}) is not the balance before it (${showMoney(before)}). Rows may be missing.`,
        )
    }

  const rows = orderDays(newestFirst ? turned(raw.rows) : raw.rows, opening)
  // "+" is often left out when only withdrawals carry a sign
  const onlyMinus = rows.some((r) => r.shared && r.sign === -1)
  const signs: (1 | -1 | null)[] = []
  let balance = opening
  let links = 0
  let verified = 0
  const corrected: string[] = []
  let unbalanced = 0
  let gap = 0

  rows.forEach((row, i) => {
    const printed = row.sign ?? (onlyMinus && row.shared ? 1 : null)
    let sign = printed
    if (row.balance === null && !row.joined) unbalanced++
    if (balance !== null && row.balance !== null) {
      const delta = row.balance - balance
      links++
      if (gap === 0 && Math.abs(delta) === row.amount) {
        verified++
        sign = delta < 0 ? -1 : 1
        if (printed && row.amount && printed !== sign) corrected.push(row.date)
      } else if (printed && gap > 0 && delta === printed * row.amount) verified++
      else {
        const change = `${delta < 0 ? '-' : '+'}${showMoney(Math.abs(delta))}`
        warnings.push(
          gap > 0
            ? `The balances do not add up on ${row.date}: rows before it have no balance or an unclear direction.`
            : `The balances do not add up on ${row.date}: the amount is ${showMoney(row.amount)} but the balance changes by ${change}.`,
        )
      }
    }
    signs[i] = sign
    if (row.balance !== null) {
      balance = row.balance
      gap = 0
    } else if (sign && balance !== null) balance += sign * row.amount
    else gap++
  })

  if (raw.guessed && (links < 2 || verified < 0.8 * links))
    throw new StatementError(
      'unsupported',
      'The columns of this statement could not be recognised. Try the CSV or Excel export of your bank.',
    )

  const edge = splitEdge(rows.map((row, i) => ({ edge: row.edge, sign: signs[i] ?? 0 })))
  const sum = (direction: 1 | -1) =>
    rows.reduce((total, row, i) => (signs[i] === direction ? total + row.amount : total), 0)
  const unknown: number[] = []
  rows.forEach((row, i) => {
    if (signs[i] || !row.amount) {
      signs[i] ??= 1
      return
    }
    const byEdge = edge !== null && row.edge !== null ? (row.edge > edge ? 1 : -1) : null
    signs[i] = byEdge
    if (!byEdge) unknown.push(i)
  })
  if (unknown.length === 1) {
    const [i] = unknown as [number]
    for (const direction of [1, -1] as const) {
      const total = raw.totals.find((t) => t.direction === direction && t.satang !== null)
      if (total && Math.abs(total.satang!) - sum(direction) === rows[i]!.amount)
        signs[i] = direction
    }
  }
  for (const i of unknown) {
    if (signs[i]) continue
    const row = rows[i]!
    const words = signFromWords(row.type) ?? signFromWords(row.description)
    signs[i] = words ?? -1
    const way = signs[i] === 1 ? 'in' : 'out'
    warnings.push(
      words
        ? `The ${showMoney(row.amount)} on ${row.date} was read as money ${way} from its wording only; the balances cannot confirm it.`
        : `It is not clear whether the ${showMoney(row.amount)} on ${row.date} came in or went out; it is counted as money out.`,
    )
  }

  if (raw.guessed)
    warnings.push(
      'The column headings could not be read, so the columns were worked out from the balances.',
    )
  if (corrected.length)
    warnings.push(
      `${corrected.length === 1 ? 'One amount was' : `${corrected.length} amounts were`} printed as the opposite direction of what the balance shows; the balance was followed (first on ${corrected[0]}).`,
    )
  if (unbalanced === rows.length)
    warnings.push('This statement has no running balance, so the amounts could not be verified.')
  else if (unbalanced)
    warnings.push(
      `${unbalanced === 1 ? 'One row has' : `${unbalanced} rows have`} no balance and could only be checked together with the next one.`,
    )

  const last = rows.at(-1)!
  const lastBalance = last.balance ?? balance
  if (raw.closing.length && lastBalance !== null && !raw.closing.includes(lastBalance))
    warnings.push(
      `The closing balance on the statement (${showMoney(raw.closing.at(-1)!)}) is not the balance of the last row (${showMoney(lastBalance)}).`,
    )
  checkTotals(raw, rows, signs as (1 | -1)[], warnings)
  if (raw.period) {
    const { from, to } = raw.period
    const odd = rows.find((row) => row.date < from || row.date > to)
    if (odd)
      warnings.push(`The row of ${odd.date} is outside the statement period ${from} to ${to}.`)
  }
  const accounts = findAccounts(raw.frame)
  if (accounts.length > 1)
    warnings.push(
      'This statement names more than one account; check that the rows belong together.',
    )

  const first = rows[0]!
  if (opening === null && first.balance !== null) opening = first.balance - signs[0]! * first.amount
  const closing = lastBalance ?? raw.closing.at(-1) ?? null
  const dates = rows.map((row) => row.date)
  return {
    bank: raw.bank,
    accountLast4: (accounts.length === 1 && accounts[0]) || null,
    currency: findCurrency(raw.frame),
    from: raw.period?.from ?? dates.reduce((a, b) => (a < b ? a : b)),
    to: raw.period?.to ?? dates.reduce((a, b) => (a > b ? a : b)),
    openingBalance: opening === null ? null : toMoney(opening),
    closingBalance: closing === null ? null : toMoney(closing),
    rows: rows.map((row, i) => ({
      date: row.date,
      time: row.time,
      amount: toMoney(signs[i]! * row.amount || 0),
      balance: row.balance === null ? null : toMoney(row.balance),
      type: row.type,
      description: row.description,
      channel: row.channel,
    })),
    warnings: shorten([...new Set(warnings)]),
  }
}

/** Totals may be printed per page or once; any of them, or their sum, may be the right one. */
function checkTotals(
  raw: RawStatement,
  rows: RawRow[],
  signs: (1 | -1)[],
  warnings: string[],
): void {
  for (const direction of [1, -1] as const) {
    const mine = rows.filter((_, i) => signs[i] === direction)
    const name = direction === 1 ? 'deposits' : 'withdrawals'
    const totals = raw.totals.filter((t) => t.direction === direction)
    const agrees = (printed: number[], actual: number) =>
      !printed.length || printed.includes(actual) || printed.reduce((a, b) => a + b, 0) === actual
    const sums = totals.flatMap((t) => (t.satang === null ? [] : [Math.abs(t.satang)]))
    const sum = mine.reduce((total, row) => total + row.amount, 0)
    if (!agrees(sums, sum))
      warnings.push(
        `The statement gives ${showMoney(sums.at(-1)!)} as total ${name}, but the rows add up to ${showMoney(sum)}.`,
      )
    const counts = totals.flatMap((t) => (t.count === null ? [] : [t.count]))
    if (!agrees(counts, mine.length))
      warnings.push(`The statement counts ${counts.at(-1)} ${name}, but ${mine.length} were read.`)
  }
}

function shorten(warnings: string[]): string[] {
  if (warnings.length <= LIMITS.warnings) return warnings
  const kept = warnings.slice(0, LIMITS.warnings - 1)
  return [...kept, `And ${warnings.length - kept.length} more things to check.`]
}
