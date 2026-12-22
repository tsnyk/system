/**
 * Finds the transaction table in positioned text.
 *
 * Headings do not bound the data below them: they are centred, may span three lines (Kasikornbank)
 * or name two columns at once ("Withdrawal / Deposit"). So a line is read by the kind of its cells
 * (date, time, figures) and their order; positions only decide between columns of the same kind.
 */
import { takeDate, takeTime, findPeriod, type LeadingDate, type Period } from './dates'
import { LIMITS, tooManyRows } from './errors'
import { parseMoney, signedSatang, type ParsedMoney } from './money'
import type { TextRun } from './pdf'
import {
  CARRIED_IN,
  CARRIED_OUT,
  findBank,
  headingRole,
  isHeading,
  MONEY_ROLES,
  readSummary,
  splitDescriptions,
  toAmounts,
  type RawStatement,
  type Role,
} from './table'
import { joinText } from './text'

type Cell = TextRun
interface Line {
  page: number
  y: number
  size: number
  cells: Cell[]
}
interface Column {
  role: Role
  x0: number
  x1: number
}

const center = (c: { x0: number; x1: number }) => (c.x0 + c.x1) / 2
const lineText = (line: Line) => joinText(line.cells.map((c) => c.text))
const isMoney = (text: string) => parseMoney(text, true) !== null
const isTime = (text: string) => takeTime(text)?.rest === ''
const isDate = (text: string) => takeDate(text)?.rest === ''
const isFixed = (text: string) => isMoney(text) || isTime(text) || isDate(text)

/* ---------------- Runs → lines of cells ---------------- */

/** A run can hold several columns: "01/12/26 09:15 Transfer", "100.00 2,100.00". */
function splitRun(run: TextRun): Cell[] {
  const { text, x0, x1 } = run
  const cut = (from: number, to: number): Cell => ({
    ...run,
    text: text.slice(from, to).trim(),
    x0: x0 + ((x1 - x0) * from) / text.length,
    x1: x0 + ((x1 - x0) * to) / text.length,
  })
  const cuts = [0]
  const date = takeDate(text)
  if (date) cuts.push(text.length - date.rest.length)
  const time = takeTime(date ? date.rest : text)
  if (time) cuts.push(text.length - time.rest.length)
  let end = text.length
  const figures: number[] = []
  for (;;) {
    const m = / (\S+)$/.exec(text.slice(0, end))
    if (!m || m.index < cuts[cuts.length - 1]! || !isMoney(m[1]!)) break
    figures.unshift(m.index + 1)
    end = m.index
  }
  // One trailing figure may belong to the text ("Future Amount: 440.00").
  if (figures.length > 1 || (figures.length === 1 && isMoney(text.slice(0, end).trim())))
    cuts.push(...figures)
  cuts.push(text.length)
  return cuts
    .slice(1)
    .map((to, i) => cut(cuts[i]!, to))
    .filter((cell) => cell.text)
}

function mergeCells(runs: TextRun[]): Cell[] {
  const cells: Cell[] = []
  for (const run of [...runs].sort((a, b) => a.x0 - b.x0)) {
    const last = cells.at(-1)
    if (last && last.text === run.text && Math.abs(last.x0 - run.x0) < 1) continue // drawn twice
    const gap = last ? run.x0 - last.x1 : Infinity
    if (last && Math.abs(gap) < 0.5 * run.size && !isFixed(last.text) && !isFixed(run.text)) {
      last.text += (gap > 0.12 * run.size ? ' ' : '') + run.text
      last.x1 = Math.max(last.x1, run.x1)
    } else cells.push({ ...run })
  }
  return cells.flatMap(splitRun)
}

export function toLines(pages: TextRun[][]): Line[] {
  return pages.flatMap((runs, index) => {
    const lines: { y: number; runs: TextRun[] }[] = []
    for (const run of [...runs].sort((a, b) => a.y - b.y)) {
      const line = lines.at(-1)
      if (line && run.y - line.y <= Math.max(2, 0.3 * run.size)) line.runs.push(run)
      else lines.push({ y: run.y, runs: [run] })
    }
    return lines.map((line) => ({
      page: index + 1,
      y: line.y,
      size: Math.max(...line.runs.map((run) => run.size)),
      cells: mergeCells(line.runs),
    }))
  })
}

/* ---------------- Headings ---------------- */

function headingAt(lines: Line[], index: number): Column[] | null {
  const main = lines[index]!
  if (main.cells.length < 3 || takeDate(main.cells[0]!.text)) return null
  const read = (line: Line) => {
    const roles = splitDescriptions(line.cells.map((cell) => headingRole(cell.text)))
    return line.cells.flatMap((c, i) => (roles[i] ? [{ role: roles[i], x0: c.x0, x1: c.x1 }] : []))
  }
  const columns: Column[] = read(main)
  const has = (role: Role) => columns.some((column) => column.role === role)
  if (columns.length < 2 || !has('date')) return null
  for (const step of [-1, 1, -2, 2]) {
    const near = lines[index + step]
    if (!near || near.page !== main.page || Math.abs(near.y - main.y) > 2.6 * main.size) continue
    if (takeDate(near.cells[0]!.text) || near.cells.some((cell) => isMoney(cell.text))) continue
    const extra = read(near).filter(
      (column) =>
        !has(column.role) && !columns.some((c) => column.x0 < c.x1 - 1 && c.x0 < column.x1 - 1),
    )
    columns.push(...extra)
  }
  if (!isHeading(new Set(columns.map((column) => column.role)))) return null
  return columns.sort((a, b) => a.x0 - b.x0)
}

/** Nothing but column names, units and the like. */
function isHeadingOnly(line: Line): boolean {
  return line.cells.every((c) => headingRole(c.text) || /^\W*(?:thb|baht|บาท)\W*$/i.test(c.text))
}

/** Without readable headings: date … amount(s) … balance, at the positions most lines share. */
function guessColumns(lines: Line[]): Column[] | null {
  const dated = lines.filter((line) => takeDate(line.cells[0]!.text))
  const figures = dated
    .map((line) => line.cells.filter((cell) => isMoney(cell.text)))
    .filter((cells) => cells.length === 2 || cells.length === 3)
  const pairs = figures.filter((cells) => cells.length === 2)
  const triples = figures.filter((cells) => cells.length === 3)
  const usual = pairs.length >= triples.length ? pairs : triples
  if (usual.length < 3) return null
  const median = (values: number[]) => values.sort((a, b) => a - b)[values.length >> 1]!
  const roles: Role[] = usual === pairs ? ['amount', 'balance'] : ['out', 'in', 'balance']
  const money = roles.map((role, i) => ({
    role,
    x0: median(usual.map((cells) => cells[i]!.x0)),
    x1: median(usual.map((cells) => cells[i]!.x1)),
  }))
  const first = dated[0]!.cells[0]!
  return [
    { role: 'date', x0: first.x0, x1: first.x1 },
    { role: 'type', x0: first.x1 + 1, x1: money[0]!.x0 - 1 },
    ...money,
    { role: 'description', x0: money.at(-1)!.x1 + 1, x1: 1e4 },
  ]
}

/* ---------------- Rows ---------------- */

interface Draft {
  line: Line
  columns: Column[]
  date: LeadingDate
  time: string | null
  money: Partial<Record<Role, { value: ParsedMoney; cell: Cell }>>
  /** text cells of the line with the date, and of every line in printed order */
  main: Cell[]
  text: Cell[][]
  /** baseline of the last line that belongs to it */
  y: number
}

/** Which figure is the amount and which the balance; the others belong to the description. */
function pickMoney(cells: Cell[], columns: Column[]): Map<Cell, Role> {
  const money = columns.filter((column) => MONEY_ROLES.has(column.role))
  const picked = new Map<Role, { cell: Cell; distance: number }>()
  const figures = cells.filter((cell) => isMoney(cell.text))
  const balance = money.find((column) => column.role === 'balance')
  let rest = figures
  let choices = money
  if (figures.length === 2 && balance && balance === money.at(-1)) {
    picked.set('balance', { cell: figures[1]!, distance: 0 })
    rest = [figures[0]!]
    choices = money.filter((column) => column !== balance)
  }
  for (const cell of rest) {
    const [best] = choices
      .map((column) => ({ role: column.role, distance: Math.abs(center(cell) - center(column)) }))
      .sort((a, b) => a.distance - b.distance)
    if (!best) continue
    const rival = picked.get(best.role)
    if (!rival || best.distance < rival.distance)
      picked.set(best.role, { cell, distance: best.distance })
  }
  return new Map([...picked].map(([role, { cell }]) => [cell, role]))
}

function addCells(draft: Draft, cells: Cell[]): Cell[] {
  const empty = !draft.money.out && !draft.money.in && !draft.money.amount
  const picked = empty ? pickMoney(cells, draft.columns) : new Map<Cell, Role>()
  const text: Cell[] = []
  for (const cell of cells) {
    const role = picked.get(cell)
    if (role && !draft.money[role])
      draft.money[role] = { value: parseMoney(cell.text, true)!, cell }
    else if (cell.text !== '-') text.push(cell)
  }
  if (text.length) draft.text.push(text)
  return text
}

const TEXT_ROLES: Role[] = ['type', 'description', 'channel', 'branch']

/** Text columns before the amounts and after them, in printed order. */
function textColumns(columns: Column[]): { before: Column[]; after: Column[] } {
  const money = columns.filter((column) => MONEY_ROLES.has(column.role))
  const text = columns.filter((column) => TEXT_ROLES.includes(column.role))
  const edge = Math.min(...money.map(center))
  return {
    before: text.filter((column) => center(column) < edge),
    after: text.filter((column) => center(column) >= edge),
  }
}

/** Left edges of the text columns, learned from the rows that fill every column. */
type Learned = Map<Role, number[]>

function groups(draft: Draft, cells: Cell[]): [Cell[], Column[]][] {
  const { before, after } = textColumns(draft.columns)
  const { out, in: into, amount, balance } = draft.money
  const edge = Math.min(...[out, into, amount, balance].flatMap((m) => (m ? [m.cell.x0] : [])))
  return [
    [cells.filter((cell) => cell.x0 < edge), before],
    [cells.filter((cell) => cell.x0 >= edge), after],
  ]
}

function learn(drafts: Draft[]): Learned {
  const learned: Learned = new Map()
  for (const draft of drafts)
    for (const [cells, columns] of groups(draft, draft.main))
      if (columns.length && cells.length === columns.length)
        columns.forEach((column, i) => {
          learned.set(column.role, [...(learned.get(column.role) ?? []), cells[i]!.x0].slice(-50))
        })
  for (const [role, edges] of learned)
    learned.set(role, [edges.sort((a, b) => a - b)[edges.length >> 1]!])
  return learned
}

function readText(
  draft: Draft,
  learned: Learned,
): Record<'type' | 'description' | 'channel', string> {
  const found: Partial<Record<Role, string[]>> = {}
  const put = (role: Role, cell: Cell) => (found[role] ??= []).push(cell.text)
  for (const cells of draft.text)
    for (const [group, columns] of groups(draft, cells)) {
      if (cells === draft.main && group.length === columns.length) {
        group.forEach((cell, i) => put(columns[i]!.role, cell))
        continue
      }
      for (const cell of group) {
        const distance = (column: Column) => {
          const left = learned.get(column.role)?.[0]
          if (left !== undefined) return Math.abs(cell.x0 - left)
          return Math.max(column.x0 - cell.x1, cell.x0 - column.x1, 0)
        }
        const [best] = [...columns].sort((a, b) => distance(a) - distance(b))
        put(best?.role ?? 'description', cell)
      }
    }
  const text = (role: Role) => joinText(found[role] ?? [])
  const description = text('description').replace(/(?:^| )DESC ?: ?(?:-(?= |$))?/g, ' ')
  return {
    type: text('type'),
    description: joinText([description]),
    channel: text('channel') || text('branch'),
  }
}

const FOOTER =
  /^(?:page|หน้า(?:ที่)?) ?\d|computer.generated|auto.?generated|ออกโดยระบบ|ลงลายมือชื่อ|สอบถามข้อมูล|contact cent|call cent/i

/** `null`: this PDF has no transaction table. */
export function readPdfTable(pages: TextRun[][], now = new Date()): RawStatement | null {
  const lines = toLines(pages)
  const headings = new Map<number, Column[]>()
  lines.forEach((_, i) => {
    const columns = headingAt(lines, i)
    const previous = lines[[...headings.keys()].at(-1) ?? -1]
    const mirrored =
      previous &&
      previous.page === lines[i]!.page &&
      lines[i]!.y - previous.y < 2.6 * lines[i]!.size
    if (columns && !mirrored) headings.set(i, columns)
  })
  const guessed = headings.size === 0
  let columns = guessed ? guessColumns(lines) : null
  if (guessed && !columns) return null

  const firstHeading = [...headings.keys()][0]
  const start =
    firstHeading ?? lines.findIndex((l) => takeDate(l.cells[0]!.text) && l.cells.length > 2)
  const headText = lines.slice(0, start).map(lineText).join('\n')
  const period: Period | null = findPeriod(headText, now)
  const statement: RawStatement = {
    rows: [],
    carried: [],
    closing: [],
    totals: [],
    frame: headText,
    headings: firstHeading === undefined ? '' : lineText(lines[firstHeading]!),
    period,
    bank: 'other',
    problems: [],
    guessed,
  }
  const outside: string[] = []
  const drafts: Draft[] = []
  /** what happened between the rows, in order */
  const events: { at: number; line: Line }[] = []

  let current: Draft | null = null
  /** text printed above the line with the date it belongs to */
  let pending: Cell[] = []
  let headingLine: Line | null = null
  let inTable = guessed
  let page = 0
  lines.forEach((line, i) => {
    if (line.page !== page) {
      page = line.page
      // the page starts with its own frame, unless it simply continues the table
      const own = [...headings.keys()].some((at) => lines[at]!.page === page)
      inTable = columns !== null && !own
      if (current && own) current.y = -Infinity
      else current = null
    }
    const heading = headings.get(i)
    if (heading) {
      columns = heading
      headingLine = line
      inTable = true
      return
    }
    const text = lineText(line)
    if (!inTable || !columns) {
      outside.push(text)
      events.push({ at: drafts.length, line })
      const { cells } = line
      if (takeDate(cells[0]!.text) && cells.filter((cell) => isMoney(cell.text)).length > 1)
        statement.problems.push(
          `A line that looks like a transaction stands outside the table on page ${line.page} and was skipped.`,
        )
      return
    }
    // a column of row numbers may stand before the date
    const numbered = /^\d{1,6}\.?$/.test(line.cells[0]!.text) && line.cells[1]
    const cells = numbered && takeDate(numbered.text) ? line.cells.slice(1) : line.cells
    const first = cells[0]!
    const date = takeDate(first.text, period, now)
    const dateColumn = columns.find((column) => column.role === 'date')!
    if (date && date.rest === '' && first.x0 <= dateColumn.x1 + 2) {
      if (drafts.length >= LIMITS.rows * 1.1) throw tooManyRows()
      const time = cells[1] && isTime(cells[1].text) ? takeTime(cells[1].text)!.time : null
      current = { line, columns, date, time, money: {}, main: [], text: [], y: line.y }
      if (pending.length) current.text.push(pending)
      pending = []
      current.main = addCells(current, cells.slice(time ? 2 : 1))
      drafts.push(current)
      if (CARRIED_IN.test(text)) current = null
      return
    }
    if (
      headingLine?.page === line.page &&
      line.y - headingLine.y < 2.6 * line.size &&
      isHeadingOnly(line)
    )
      return
    const probe: RawStatement = { ...statement, rows: [], carried: [], closing: [], totals: [] }
    if (readSummary(text, '', probe) || CARRIED_OUT.test(text) || CARRIED_IN.test(text)) {
      events.push({ at: drafts.length, line })
      current = null
      return
    }
    if (FOOTER.test(text)) {
      outside.push(text)
      current = null
      return
    }
    const figures = line.cells.filter((cell) => isMoney(cell.text))
    const open: Draft | null = current
    const needsAmount = open && !open.money.out && !open.money.in && !open.money.amount
    if ((figures.length > 1 || figures.length === line.cells.length) && !needsAmount) {
      const after = drafts.at(-1)?.date.day
      statement.problems.push(
        `A line with figures but no date was skipped on page ${line.page}${after ? `, after ${after}` : ''}.`,
      )
      current = null
      return
    }
    const next = lines[i + 1]
    const gap = open ? line.y - open.y : Infinity
    const beforeNext =
      next?.page === line.page &&
      takeDate(next.cells[0]!.text) &&
      next.y - line.y < 0.7 * gap &&
      next.y - line.y < 1.2 * line.size
    if (beforeNext && !figures.length) {
      pending.push(...cells)
    } else if (open && (gap === Infinity || gap <= 2.3 * line.size)) {
      const time = first.x0 <= dateColumn.x1 + 2 && !open.time ? takeTime(first.text) : null
      if (time) open.time = time.time
      addCells(open, time && !time.rest ? cells.slice(1) : cells)
      open.y = line.y
    } else {
      outside.push(text)
      if (figures.length)
        statement.problems.push(
          `A line with a figure but no date was skipped on page ${line.page}.`,
        )
      if (gap > 2.3 * line.size) current = null
    }
  })

  const learned = learn(drafts)
  let event = 0
  const flush = (upTo: number) => {
    for (; event < events.length && events[event]!.at <= upTo; event++) {
      const { line } = events[event]!
      readSummary(lineText(line), `page ${line.page}`, statement)
    }
  }
  drafts.forEach((draft, i) => {
    flush(i)
    const where = `page ${draft.line.page}`
    const text = readText(draft, learned)
    const balance = draft.money.balance ? signedSatang(draft.money.balance.value) : null
    const { out, in: into, amount } = draft.money
    const label = lineText(draft.line)
    const alone = balance ?? (amount && signedSatang(amount.value))
    if (
      CARRIED_IN.test(label) &&
      (balance === null) !== (!out && !into && !amount) &&
      alone != null
    ) {
      statement.carried.push({ at: statement.rows.length, satang: alone, where })
      return
    }
    if (CARRIED_OUT.test(label) && !out && !into && !amount) {
      if (balance !== null) statement.closing.push(balance)
      return
    }
    const amounts = toAmounts({ out: out?.value, in: into?.value, amount: amount?.value })
    if (!draft.date.day || !amounts.length) {
      const day = draft.date.day ? ` of ${draft.date.day}` : ''
      statement.problems.push(
        draft.date.day
          ? `A line${day} on ${where} has no readable amount and was skipped.`
          : `A line on ${where} has a date that does not exist and was skipped.`,
      )
      return
    }
    const edge = amount && !amount.value.sign ? amount.cell.x1 : null
    amounts.forEach((part, n) => {
      statement.rows.push({
        where,
        date: draft.date.day!,
        time: draft.time,
        ...part,
        edge,
        // one line with a deposit and a withdrawal: the balance is that after both
        balance: n === amounts.length - 1 ? balance : null,
        type: text.type || null,
        description: text.description,
        channel: text.channel || null,
      })
    })
  })
  flush(Infinity)
  statement.bank = findBank(headText, outside.join('\n'))
  return statement
}
