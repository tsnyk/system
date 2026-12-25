import { toSatang } from '../format'
import { takeDate, takeTime } from '../statements/dates'
import { labelKey, normalizeText } from '../statements/text'
import type { Bank, Money, SlipData } from '../types'

/** From the QR code of a slip, which is never misread. */
export interface SlipCode {
  bank: Bank | null
  reference: string
}

const BANK_CODES: Record<string, Bank> = {
  '002': 'bbl',
  '004': 'kbank',
  '006': 'ktb',
  '011': 'ttb',
  '014': 'scb',
  '025': 'bay',
  '030': 'gsb',
}

/** Two digits of tag, two of length, then the value. Null if it is anything else. */
function fields(text: string): Map<string, string> | null {
  const found = new Map<string, string>()
  for (let at = 0; at < text.length;) {
    const head = /^(\d\d)(\d\d)/.exec(text.slice(at, at + 4))
    if (!head) return null
    const end = at + 4 + Number(head[2])
    if (end > text.length) return null
    found.set(head[1], text.slice(at + 4, end))
    at = end
  }
  return found
}

/** Thai banks print a QR code on their slips: the sending bank and the number of the transfer. */
export function parseSlipCode(text: string): SlipCode | null {
  const outer = fields(text.trim())
  const inner = outer?.get('51') === 'TH' ? fields(outer.get('00') ?? '') : null
  const reference = inner?.get('02')
  if (!inner || !reference) return null
  return { bank: BANK_CODES[inner.get('01') ?? ''] ?? null, reference }
}

// Compared with labelKey(), so without spaces and Thai marks: those are what is misread most.
const key = (...words: string[]) => new RegExp(words.map(labelKey).join('|'))
const AMOUNT = key('จำนวน', 'ยอดเงิน', 'ยอดชำระ', 'ยอดโอน', 'amount', 'total')
const FEE = key('ค่าธรรมเนียม', 'fee')
const REFERENCE = key(
  'เลขที่รายการ',
  'รหัสอ้างอิง',
  'เลขที่อ้างอิง',
  'หมายเลขอ้างอิง',
  'reference',
  'refno',
  'transactionid',
  'transactionno',
)
const DONE = /สาเร|successful|completed/
const PAYEE =
  /^(?:ไปยัง|ไปที่|ชื่อผู้รับ(?:เงิน)?|ผู้รับ(?:เงิน)?|ร้านค้า|to|recipient|receiver|merchant)(?=[\s:]|$)[\s:]*/i

const BANKS: [Bank, RegExp][] = [
  ['kbank', /กสิกร|kasikorn|kbank|k ?plus|make by/i],
  ['ktb', /กรุงไทย|krungthai|krung thai/i],
  ['scb', /ไทยพาณิชย|siam commercial|\bscb\b/i],
  ['bbl', /ธนาคารกรุงเทพ|ธ\. ?กรุงเทพ|bangkok bank|bualuang/i],
  ['bay', /กรุงศรี|krungsri|ayudhya/i],
  ['ttb', /ทหารไทย|ธนชาต|\bttb\b|tmbthanachart/i],
  ['gsb', /ออมสิน|government savings|\bgsb\b|mymo/i],
  ['truemoney', /true ?money|ทรู ?มัน ?นี่|วอลเล็ท|วอลเล็ต/i],
]

const MONEY = /(?<![\d.,/-])(\d{1,3}(?:, ?\d{3})+|\d{1,9})\. ?(\d{2})(?![\d.,/-])/
/** "xxx-x-x1234-x", "x-5678": an account number with most digits hidden. */
const isAccount = (line: string) =>
  /^[xX*•\d\s-]+$/.test(line) && /[xX*•]/.test(line) && line.replace(/\D/g, '').length >= 3

const moneyIn = (line: string): Money | null => {
  const [, whole, satang] = MONEY.exec(line) ?? []
  if (!whole) return null
  const amount = `${Number(whole.replace(/[, ]/g, ''))}.${satang}`
  return toSatang(amount) > 0 ? amount : null
}

function findAmount(lines: string[], keys: string[]): Money | null {
  const isFee = (i: number) => FEE.test(keys[i] ?? '')
  for (const [i, label] of keys.entries()) {
    if (!AMOUNT.test(label) || isFee(i)) continue
    const amount = moneyIn(lines[i]) ?? (isFee(i + 1) ? null : moneyIn(lines[i + 1] ?? ''))
    if (amount) return amount
  }
  const loose = lines.findIndex(
    (line, i) =>
      /บาท|thb|baht|฿/i.test(line) &&
      !isFee(i) &&
      !(isFee(i - 1) && !MONEY.test(lines[i - 1])) &&
      moneyIn(line),
  )
  return loose < 0 ? null : moneyIn(lines[loose])
}

function findMoment(lines: string[], now: Date): Pick<SlipData, 'date' | 'time'> {
  // ุ and ู appear in no short name of a month, but are read into them.
  for (const text of [lines, lines.map((line) => line.replace(/[ุู]/g, ''))]) {
    for (const line of text) {
      for (const { index } of line.matchAll(/(?<![\d/.-])\d/g)) {
        const found = takeDate(line.slice(index), null, now)
        // Tomorrow, because this clock may be behind.
        const latest = new Date(now.getTime() + 86_400_000).toISOString().slice(0, 10)
        if (!found?.day || found.day > latest || found.day < '2010-01-01') continue
        const time = /(?<!\d)\d{1,2}[:.]\d{2}/.exec(found.rest)
        return {
          date: found.day,
          time: (time && takeTime(time[0].replace('.', ':'))?.time) || null,
        }
      }
    }
  }
  return { date: null, time: null }
}

/** For telling whether two slips paid the same one, whatever title or spacing was read. */
export const receiverKey = (name: string) =>
  labelKey(name.replace(/^\s*(?:นางสาว|นาง|นาย|น\.? ?ส\.?|mrs|mr|ms|miss)[.\s]+/i, '')) ||
  labelKey(name)

/** A name, not a bank ("ธ." is short for one), an account number or a label. */
const isName = (line: string) =>
  /\p{L}{3}/u.test(line) &&
  !isAccount(line) &&
  !/^(?:ธ\.|ธนาคาร|bank\b)/i.test(line) &&
  !BANKS.some(([, bank]) => bank.test(line)) &&
  ![AMOUNT, FEE, REFERENCE].some((label) => label.test(labelKey(line)))

function findPayee(lines: string[]): string | null {
  for (const [i, line] of lines.entries()) {
    const label = PAYEE.exec(line)
    if (!label) continue
    const name = [line.slice(label[0].length), lines[i + 1] ?? ''].find(isName)
    if (name) return name.trim().slice(0, 200)
  }
  // Without labels: the name above the second account number, the first is the sender's.
  const accounts = lines.flatMap((line, i) => (isAccount(line) ? [i] : []))
  if (accounts.length === 0) return null
  const [sender, receiver] = accounts
  const name =
    receiver === undefined
      ? lines.slice(sender + 1).find(isName)
      : lines
          .slice(sender + 1, receiver)
          .filter(isName)
          .at(-1)
  return name?.trim().slice(0, 200) ?? null
}

function findReference(lines: string[], keys: string[]): string | null {
  for (const [i, label] of keys.entries()) {
    if (!REFERENCE.test(label)) continue
    for (const line of [lines[i], lines[i + 1] ?? '']) {
      const code = line.match(/[A-Za-z0-9]{8,40}/g)?.find((word) => /\d{3}/.test(word))
      if (code) return code
    }
  }
  return null
}

/** Reads the text of a picture. Null: it is not a slip. */
export function parseSlip(
  text: string,
  code: SlipCode | null = null,
  now = new Date(),
): SlipData | null {
  const lines = text.split('\n').map(normalizeText).filter(Boolean)
  const keys = lines.map(labelKey)
  const amount = findAmount(lines, keys)
  const reference = code?.reference ?? findReference(lines, keys)
  const signs = [
    amount !== null && keys.some((line) => AMOUNT.test(line)),
    reference !== null || keys.some((line) => REFERENCE.test(line)),
    keys.some((line) => DONE.test(line)),
    keys.some((line) => FEE.test(line)),
  ].filter(Boolean).length
  if (!code && signs < 2) return null

  const all = lines.join('\n')
  const [first] = BANKS.flatMap(([bank, name]) => {
    const at = all.search(name)
    return at < 0 ? [] : [{ bank, at }]
  }).sort((a, b) => a.at - b.at)
  return {
    bank: code?.bank ?? first?.bank ?? null,
    amount,
    ...findMoment(lines, now),
    reference,
    payee: findPayee(lines),
  }
}
