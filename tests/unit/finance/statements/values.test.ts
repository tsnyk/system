import { describe, expect, test } from 'vitest'
import { findPeriod, takeDate, takeTime } from '@/apps/finance/statements/dates'
import { parseMoney, showMoney, toMoney } from '@/apps/finance/statements/money'
import { signFromWords } from '@/apps/finance/statements/reconcile'
import { findAccounts, findBank, headingRole } from '@/apps/finance/statements/table'
import { normalizeText } from '@/apps/finance/statements/text'

const now = new Date('2026-12-22T00:00:00Z')
const day = (text: string) => takeDate(text, null, now)?.day

describe('dates', () => {
  test.each([
    ['01/12/2569', '2026-12-01'],
    ['1/12/69', '2026-12-01'],
    ['01-12-26', '2026-12-01'],
    ['01/12/2026', '2026-12-01'],
    ['2026-12-01', '2026-12-01'],
    ['1 ม.ค. 69', '2026-01-01'],
    ['15 มี.ค. 2569', '2026-03-15'],
    ['30 เม.ย. 69', '2026-04-30'],
    ['30 มิ.ย. 69', '2026-06-30'],
    ['5 ธันวาคม 2569', '2026-12-05'],
    ['01 Jan 26', '2026-01-01'],
    ['01JAN26', '2026-01-01'],
    ['29/02/67', '2024-02-29'],
    ['31/02/2026', null],
    ['15 รายการ 25', undefined],
    ['123-4-56789-0', undefined],
    ['1,234.50', undefined],
  ])('%s', (text, expected) => expect(day(text)).toBe(expected))

  test('the printed period settles a two-digit year', () => {
    const period = findPeriod('รอบระหว่างวันที่ 01/12/2543 - 31/12/2543', now)!
    expect(period).toEqual({ from: '2000-12-01', to: '2000-12-31' })
    expect(takeDate('05/12/43', period, now)?.day).toBe('2000-12-05')
    expect(findPeriod('1 ธ.ค. 69 ถึง 31 ธ.ค. 69', now)).toEqual({
      from: '2026-12-01',
      to: '2026-12-31',
    })
  })

  test('times', () => {
    expect(takeTime('9:05:33 x')).toEqual({ time: '09:05', rest: 'x' })
    expect(takeTime('09.05 น.')?.time).toBe('09:05')
    expect(takeTime('10.22')).toBeNull()
    expect(takeTime('25:00')).toBeNull()
  })
})

describe('money', () => {
  test.each([
    ['1,234.50', 123450, null],
    ['(99.00)', 9900, -1],
    ['-99.00', 9900, -1],
    ['99.00-', 9900, -1],
    ['+0.05', 5, 1],
    ['10.00 DR', 1000, -1],
    ['฿ 10.00', 1000, null],
  ])('%s', (text, satang, sign) => expect(parseMoney(text, true)).toEqual({ satang, sign }))

  test('not money', () => {
    for (const text of ['1234', '1,23.00', '12.345', '(1.00', '12345678901.00', '1.00 X', ''])
      expect(parseMoney(text, true)).toBeNull()
    expect(parseMoney('1234', false)?.satang).toBe(123400)
    expect(parseMoney('1234.5', false)?.satang).toBe(123450)
  })

  test('output', () => {
    expect([toMoney(-5), toMoney(123450), toMoney(0)]).toEqual(['-0.05', '1234.50', '0.00'])
    expect([showMoney(123456789), showMoney(-100000), showMoney(99900)]).toEqual([
      '1,234,567.89',
      '-1,000.00',
      '999.00',
    ])
  })
})

describe('text', () => {
  test('Thai text as PDFs deliver it', () => {
    expect(normalizeText('ชําระเงิน')).toBe('ชำระเงิน')
    expect(normalizeText('ช ำระ')).toBe('ชำระ')
    expect(normalizeText('นํ้า')).toBe('น้ำ')
    expect(normalizeText('ท')).toBe('ที่')
    expect(normalizeText('ฝาก  เงิน​')).toBe('ฝาก เงิน')
  })

  test('headings', () => {
    const roles = [
      'วันที่/เวลา',
      'รายการ',
      'รายการถอน',
      'ฝากเงิน',
      'ยอดเงินคงเหลือ',
      'ถอนเงิน / ฝากเงิน',
      'เวลา/วันที่มีผล',
      'ช่องทาง',
      'Trn.Time',
      'Outstanding Balance',
      'Cheque No.',
      'hello',
    ]
    expect(roles.map(headingRole)).toEqual([
      'date',
      'type',
      'out',
      'in',
      'balance',
      'amount',
      'time',
      'channel',
      'time',
      'balance',
      'description',
      null,
    ])
  })

  test('bank and account', () => {
    expect(findBank('ถนนกรุงเทพ', 'KASIKORNBANK … โอนไป กรุงไทย')).toBe('kbank')
    expect(findBank('ธนาคารออมสิน')).toBe('gsb')
    expect(findBank('nothing')).toBe('other')
    expect(findAccounts('Account Number 123-4-56789-0 Branch Code 0123')).toEqual(['7890'])
    expect(findAccounts('เลขที่บัญชี xxx-x-x1234-x')).toEqual([''])
    expect(findAccounts('ref 123456')).toEqual([])
  })

  test('direction from the wording', () => {
    expect(
      ['รับโอนเงิน', 'โอนเงิน', 'ชำระเงิน', 'ดอกเบี้ย', 'Transfer Withdrawal', 'ภาษีดอกเบี้ย', null].map(
        signFromWords,
      ),
    ).toEqual([1, -1, -1, 1, -1, null, null])
  })
})
