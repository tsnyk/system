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
  '088': 'other', // CLICX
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
  // TrueMoney uses the number of the bank behind it, with references of its own.
  const bank = reference.startsWith('APF') ? 'truemoney' : BANK_CODES[inner.get('01') ?? '']
  return { bank: bank ?? null, reference }
}

// Compared with labelKey(), so without spaces and Thai marks: those are what is misread most.
const key = (...words: string[]) => new RegExp(words.map(labelKey).join('|'))
const AMOUNT = key('จำนวน', 'ยอดเงิน', 'ยอดชำระ', 'ยอดโอน', 'amount', 'total')
const FEE = key('ค่าธรรมเนียม', 'fee')
const BALANCE = key('คงเหลือ', 'balance')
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
/** Old slips of TrueMoney have the name in the title; "โอนเงินให้" is often misread. */
const TITLE = /^.{0,4}?(?:transfer to|โอน.{2,6}?น ?ให้)\s+/i
const FROM_WALLET = /^\W*(?:from wallet|จากวอลเล็[ทต])/i
const PAYEE =
  /^(?:ไปยัง|ไปที่|ชื่อผู้รับ(?:เงิน)?|ผู้รับ(?:เงิน)?|ร้านค้า|to|recipient|receiver|merchant)(?! see the)(?=[\s:]|$)[\s:]*/i

const BANKS: [Bank, RegExp][] = [
  ['kbank', /กสิกร|kasikorn|kbank|k ?plus|make by/i],
  ['ktb', /กรุงไทย|krungthai|krung thai/i],
  ['scb', /ไทยพาณิชย|siam commercial|\bscb\b/i],
  ['bbl', /ธนาคารกรุงเทพ|ธ\. ?กรุงเทพ|bangkok bank|bualuang/i],
  ['bay', /กรุงศรี|krungsri|ayudhya/i],
  ['ttb', /ทหารไทย|ธนชาต|\bttb\b|tmbthanachart/i],
  ['gsb', /ออมสิน|government savings|\bgsb\b|mymo/i],
  ['truemoney', /true ?money|ทรู? ?มัน ?นี|วอลเล็[ทต]/i],
]

/** What only the app of the sender prints; a bank that is named may be the receiver's. */
const APPS: [Bank, RegExp][] = [
  ['other', /\bcli\S?x\b/i], // CLICX, with a mirrored C
  ['truemoney', /^true(?: ?money)?$|from wallet|จากวอลเล็[ทต]|isv transaction/im],
]

const MONEY = /(?<![\d.,/-])(\d{1,3}(?:, ?\d{3})+|\d{1,9})\. ?(\d{2})(?![\d.,/-])/
/** "xxx-x-x1234-x", "140-xxxx-0393": an account number with most digits hidden. */
const isAccount = (line: string) =>
  (/^[xX*•%\d\s"|.-]+$/.test(line) &&
    /[xX*•%]/.test(line) &&
    line.replace(/\D/g, '').length >= 3) ||
  /[\d-][*•%]{2,}|[*•%]{2,}[-. ]*\d/.test(line)

const moneyIn = (line: string): Money | null => {
  const [, whole, satang] = MONEY.exec(line) ?? []
  if (!whole) return null
  const amount = `${Number(whole.replace(/[, ]/g, ''))}.${satang}`
  return toSatang(amount) > 0 ? amount : null
}

function findAmount(lines: string[], keys: string[]): Money | null {
  const isOther = (i: number) => FEE.test(keys[i] ?? '') || BALANCE.test(keys[i] ?? '')
  /** the value of a fee or balance whose label is on the line above */
  const isBelowOther = (i: number) => isOther(i - 1) && !MONEY.test(lines[i - 1])
  for (const [i, label] of keys.entries()) {
    if (!AMOUNT.test(label) || isOther(i)) continue
    // The picture behind the text is read as lines of its own.
    for (let at = i; at <= i + 3 && at < lines.length && !isOther(at); at++) {
      const amount = moneyIn(lines[at])
      if (amount) return amount
    }
  }
  const free = lines.filter((_, i) => !isOther(i) && !isBelowOther(i))
  const loose =
    free.find((line) => /บาท|th[be]\b|baht|฿|^pay /i.test(line) && moneyIn(line)) ??
    // Alone on its line; the sign for baht is read as another letter or digit.
    free.find((line) => moneyIn(line) && /^(?:\S )?[\d,. ]+(?: \S{1,4})?$/.test(line))
  return loose === undefined ? null : moneyIn(loose)
}

/** "2:06 PM" is 14:06 */
function clock([, hour, minute, half]: RegExpExecArray): string | null {
  const hours = half ? (Number(hour) % 12) + (half.toLowerCase() === 'p' ? 12 : 0) : hour
  return takeTime(`${hours}:${minute}`)?.time ?? null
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
        const time = /(?<!\d)(\d{1,2})[:.](\d{2})(?: ?([ap])\.?m\b)?/i.exec(found.rest)
        return { date: found.day, time: time && clock(time) }
      }
    }
  }
  return { date: null, time: null }
}

/** For telling whether two slips paid the same one, whatever title or spacing was read. */
export const receiverKey = (name: string) =>
  labelKey(name.replace(/^\s*(?:นางสาว|นาง|นาย|น\.? ?ส\.?|mrs|mr|ms|miss)[.\s]+/i, '')) ||
  labelKey(name)

const isLabel = (line: string) =>
  [AMOUNT, FEE, BALANCE, REFERENCE].some((label) => label.test(labelKey(line)))

/** A name, not a bank ("ธ." is short for one), a number or a label. */
const isName = (line: string) =>
  /\p{L}{3}/u.test(line) &&
  !isAccount(line) &&
  !/\d:\d\d/.test(line) &&
  !/^(?:ธ\.|ธนาคาร|bank\b|true$|from\b|จาก|payment\b|biller\b|order\b|scan\b|to see\b|สแกน)/i.test(
    line,
  ) &&
  !/prompt ?pay|พร้อมเพย์/i.test(line) &&
  !/^(?=\S*\d{3})\S+$/.test(line) &&
  !DONE.test(labelKey(line)) &&
  !BANKS.some(([, bank]) => bank.test(line)) &&
  !isLabel(line)

/** Logos beside the text are read as a mark or a letter in front of it. */
const cleanName = (line: string) =>
  line
    .replace(/^[^\p{L}\d(]+/u, '')
    .trim()
    .slice(0, 200)

function findPayee(lines: string[], bank: Bank | null, amount: Money | null): string | null {
  for (const [i, line] of lines.entries()) {
    const title = TITLE.exec(line)
    const label = title ?? PAYEE.exec(line)
    if (!label) continue
    const name = [line.slice(label[0].length), lines[i + 1] ?? ''].find(isName)
    if (name) return cleanName(name)
  }
  const wallet = lines.findIndex((line) => FROM_WALLET.test(line))
  if (wallet >= 0) {
    const name = lines.slice(wallet + 1).find((line) => isName(line) || isLabel(line))
    return name && isName(name) ? cleanName(name) : null
  }
  const accounts = lines.flatMap((line, i) => (isAccount(line) ? [i] : []))
  const paid = amount ? lines.findIndex((line) => moneyIn(line) === amount) : -1
  const above = lines.slice(0, Math.max(0, paid))
  // A shop paid with TrueMoney is above the amount, below what is left of the logo.
  if (bank === 'truemoney' && accounts.length === 0) {
    const [name] = above.filter(isName).sort((a, b) => b.length - a.length)
    return name ? cleanName(name) : null
  }
  // CLICX has the receiver first, then the amount, then the sender.
  if (bank === 'other') {
    const name = above.find((line) => isName(line) && !/\bcli\S?x\b/i.test(line))
    return name ? cleanName(name) : null
  }
  // Without labels: the first name below the account number of the sender.
  if (accounts.length === 0) {
    const name = bank === 'kbank' ? above.filter(isName)[1] : undefined
    return name ? cleanName(name) : null
  }
  const [sender] = accounts
  const end = lines.findIndex((line, i) => i > sender && isLabel(line))
  const name = lines.slice(sender + 1, end < 0 ? undefined : end).find(isName)
  return name ? cleanName(name) : null
}

function findReference(lines: string[], keys: string[]): string | null {
  for (const [i, label] of keys.entries()) {
    if (!REFERENCE.test(label)) continue
    for (const line of [lines[i], lines[i + 1] ?? '']) {
      const code = line
        .match(/[A-Za-z0-9]{8,40}/g)
        ?.find((word) => word.replace(/\D/g, '').length >= 4)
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
  const lines = text
    .split('\n')
    // What is left of a logo, far in front of the text.
    .map((line) =>
      normalizeText(line.replace(/^\s*(?!to\s|fee\s|pay\s)\S{1,4}\s{3,}(?=\p{L})/iu, '')),
    )
    .filter(Boolean)
  const keys = lines.map(labelKey)
  const amount = findAmount(lines, keys)
  const reference = code?.reference ?? findReference(lines, keys)
  const all = lines.join('\n')
  const app = APPS.find(([, sign]) => sign.test(all))?.[0]
  const signs = [
    amount !== null && keys.some((line) => AMOUNT.test(line)),
    reference !== null || keys.some((line) => REFERENCE.test(line)),
    keys.some((line) => DONE.test(line)),
    keys.some((line) => FEE.test(line)),
    app !== undefined || lines.some((line) => TITLE.test(line)),
  ].filter(Boolean).length
  if (!code && signs < 2) return null

  const [first] = BANKS.flatMap(([bank, name]) => {
    const at = all.search(name)
    return at < 0 ? [] : [{ bank, at }]
  }).sort((a, b) => a.at - b.at)
  const bank = code?.bank ?? app ?? first?.bank ?? null
  return {
    bank,
    amount,
    ...findMoment(lines, now),
    reference,
    payee: findPayee(lines, bank, amount),
  }
}

/** Two readings of one picture: the second fills in what the first has missed. */
export function mergeSlips(first: SlipData | null, second: SlipData | null): SlipData | null {
  if (!first || !second) return first ?? second
  // A time belongs to its day.
  const { date, time } = first.date && (first.time || first.date !== second.date) ? first : second
  return {
    bank: first.bank ?? second.bank,
    amount: first.amount ?? second.amount,
    date: date ?? first.date,
    time,
    reference: first.reference ?? second.reference,
    payee: first.payee ?? second.payee,
  }
}
