import { describe, expect, it } from 'vitest'

import { pickPayment } from '@/apps/finance/slips/match'
import { parseSlip, parseSlipCode, receiverKey } from '@/apps/finance/slips/parse'

const NOW = new Date('2026-12-25T12:00:00Z')

// What Tesseract made of invented slips, mistakes included.
const KBANK = `โอนเจินสําเรือ
25 ธ.ค. 69 10:32 u.
นาย ทดสอบ ก
ธ.กสิกรไทย
XXX-X-X1234-x
ds
น.ส. ตัวอย่าง ข
ธ.โทยพาณิชย์
XXX-X-X5678-X
เลขที่รายการ:
016359103215ABC01234.
จํานวน:
1,250.00 บาท
ค่าธรรมเนียม:
0.00 บาท`
const SCB = `โอนเจงินสําเรือ
24 ธุ.ค. 2569 - 18:05
รหัสอ้างอิง: 202612245AbCdEfGh123
จาก นาย ทดสอบ ก
XXX-XXX123-4
ไปยัง ร้านหนังสือ สมมติ
x-5678
จํานวนเงิน                                     350.00`
const KTB = `Krungthai กรุงไทย
โอนเจงินสําเรือ
รหัสอ้างอิง A1b2c3d4e5f6
นาย ทดสอบ ก
กรุงไทย
XXX-X-XX1 23-4
บริษัท ตัวอย่าง จําคัด
กสิกรไทย
จํานวนเงิน                               89.50 บาท
ค่าธรรมเนียม                             0.00 บาท
วันที่ทํารายการ                 03 ธ.ค. 2569 - 09:07`
const TRUEMONEY = `1หนอทาอทอหท
ทํารายการสําเร็จ
โอนเงินไปวอลเล็ท
ชื่อผู้รับ                               ตัวอย่าง u***
หมายเลขวอลเล็ท                      O8x-xxx-5678
จํานวนเงิน                              199.00 บาท
วันที่-เวลา                       22/12/2569 21:15
เลขที่รายการ                     50012345678901`
const ENGLISH = `Transfer Completed
25 Dec 2026 10:32
From MR. TEST A
Bangkok Bank
123-4-xxx567
To SAMPLE SHOP
Krungsri
Amount                                  2,000.00 THB
Fee                                               0.00 THB
Reference no. 2026122510320012345`

describe('reading a slip', () => {
  it.each([
    [
      'Kasikornbank',
      KBANK,
      {
        bank: 'kbank',
        amount: '1250.00',
        date: '2026-12-25',
        time: '10:32',
        reference: '016359103215ABC01234',
        payee: 'น.ส. ตัวอย่าง ข',
      },
    ],
    [
      'SCB, with a wrong mark in the month',
      SCB,
      {
        bank: null,
        amount: '350.00',
        date: '2026-12-24',
        time: '18:05',
        reference: '202612245AbCdEfGh123',
        payee: 'ร้านหนังสือ สมมติ',
      },
    ],
    [
      'Krungthai',
      KTB,
      {
        bank: 'ktb',
        amount: '89.50',
        date: '2026-12-03',
        time: '09:07',
        payee: 'บริษัท ตัวอย่าง จำคัด',
      },
    ],
    [
      'TrueMoney',
      TRUEMONEY,
      {
        bank: 'truemoney',
        amount: '199.00',
        date: '2026-12-22',
        time: '21:15',
        reference: '50012345678901',
        payee: 'ตัวอย่าง u***',
      },
    ],
    [
      'English',
      ENGLISH,
      {
        bank: 'bbl',
        amount: '2000.00',
        date: '2026-12-25',
        time: '10:32',
        reference: '2026122510320012345',
        payee: 'SAMPLE SHOP',
      },
    ],
  ])('%s', (_name, text, expected) => {
    expect(parseSlip(text, null, NOW)).toMatchObject(expected)
  })

  it('refuses other pictures', () => {
    expect(parseSlip('พรุ่งนี้กินข้าวกันไหม 10:32\nได้เลย ราคา 250 บาทเองนะ', null, NOW)).toBeNull()
    expect(parseSlip('Big sale! 199.00 THB', null, NOW)).toBeNull()
    expect(parseSlip('', null, NOW)).toBeNull()
  })

  it('never takes the fee for the amount', () => {
    const text = 'โอนเงินสำเร็จ\nรหัสอ้างอิง ABC12345678\nค่าธรรมเนียม\n25.00 บาท'
    expect(parseSlip(text, null, NOW)).toMatchObject({ amount: null })
  })

  it('trusts the QR code more than the text', () => {
    const ref = '014242082547BPP04320'
    const code = parseSlipCode(`0041000600000101030060220${ref}5102TH9104ABCD`)
    expect(code).toEqual({ bank: 'ktb', reference: ref })
    expect(parseSlip(SCB, code, NOW)).toMatchObject({ bank: 'ktb', reference: ref })
    expect(parseSlipCode('https://example.com')).toBeNull()
  })

  it('knows a receiver again whatever the title', () => {
    expect(receiverKey('น.ส. ตัวอย่าง ข')).toBe(receiverKey('นางสาว ตัวอย่าง  ข'))
    expect(receiverKey('MR. Test A')).toBe(receiverKey('TEST A'))
  })
})

describe('finding the payment of a slip', () => {
  const at = (id: number, date: string, time: string | null, bank = null) => ({
    id,
    date,
    time,
    bank,
  })
  const slip = at(0, '2026-12-25', '00:03')

  it('takes the closest within minutes, also across midnight', () => {
    expect(
      pickPayment(slip, [at(1, '2026-12-25', '09:00'), at(2, '2026-12-24', '23:58')])?.id,
    ).toBe(2)
  })
  it('without a time takes the only one of the day, and never guesses', () => {
    expect(pickPayment(slip, [at(1, '2026-12-25', null)])?.id).toBe(1)
    expect(pickPayment(slip, [at(1, '2026-12-25', null), at(2, '2026-12-25', null)])).toBeNull()
  })
  it('leaves other times and other banks alone', () => {
    expect(pickPayment(slip, [at(1, '2026-12-25', '15:00')])).toBeNull()
    expect(
      pickPayment({ ...slip, bank: 'scb' }, [
        { ...at(1, '2026-12-25', '00:03'), bank: 'ktb' as const },
      ]),
    ).toBeNull()
  })
})
