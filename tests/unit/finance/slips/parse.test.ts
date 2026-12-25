import { describe, expect, it } from 'vitest'

import { pickPayment } from '@/apps/finance/slips/match'
import { mergeSlips, parseSlip, parseSlipCode, receiverKey } from '@/apps/finance/slips/parse'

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

const KPLUS = `| Transfer Completed          K+
16 Jul 26 2:06 PM
MR. TEST A
KBank
%%%-%- x1 2 3 4 -X
. SAMPLE RECEIVER
140-%%%%%%%%-5678
Transaction ID:
016197140600ABC01234
Amount:                  wee
i 4
40.00 Baht         ee
Fee:
0.00 Baht      Scan for Verify Slip`
const TRUEMONEY_SHOP = `true
ร้านชา สมมติ สาขา 1
|  a  |
8 45.00
Payment method                             Wallet
Transaction date           01 Sep 2026 16:56:50
Order ID              0260901000000000AB1CD
Transaction ID         2609010000000000A123
Total amount                                B 45.00
Scan this QR code to see the
transaction details.`
const TRUEMONEY_PERSON = `true
B 74.00
2 ทดสอบ ตัว***
“Sy     TrueMoney account ***-***-1234
From wallet
    MISS SAMPLE RECEI****
004-*********-567
PromptPay
Transaction date          15 May 2026 16:30:48
Reference number             50012345678901
to see the transaction details.`
const TRUEMONEY_OLD = `โอนเจินให้ ด.ช. ตัวอย่าง สมมติ
Pay 40.00 B
วันที่-เวลา 15/12/2566 22:45:59
เลขที่อ้างอิง 5001234567 8901
ช่องทางการโอนเงิน ทรมันนี่
ค่าธรรมเนียม 0.00 บาท
เงินคงเหลือ 15.00 บาท`
const CLICX = `Transfer successful                           แส CLIDX
15 Nov 2026, 18:46
le     SAMPLE RECEIVER
Krungthai Bank ๑ + «567 8
7 100.00
น       Test Aee
CLICX eee © 6012 3
Scan to verify
Reference no. D18D263190000000X1R2`
const NEXT = `Transfer Completed
Ref. no. A1b2c3d4e5f6a7b8c
TEST A* * *
Krungthai
XXX-X-XX123-4
a   MISS SAMPLE RECEIVER
PromptPay
XXX-XXXXXXXX-5678
งหหูหู                                 50.00 tHe
Fee                                              0.00 THB
Transaction date                 18 Nov 2026 - 08:08`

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
    [
      'K PLUS in English, with a picture behind the text',
      KPLUS,
      {
        bank: 'kbank',
        amount: '40.00',
        date: '2026-07-16',
        time: '14:06',
        reference: '016197140600ABC01234',
        payee: 'SAMPLE RECEIVER',
      },
    ],
    [
      'TrueMoney, paid to a shop',
      TRUEMONEY_SHOP,
      {
        bank: 'truemoney',
        amount: '45.00',
        date: '2026-09-01',
        time: '16:56',
        reference: '2609010000000000A123',
        payee: 'ร้านชา สมมติ สาขา 1',
      },
    ],
    [
      'TrueMoney, sent to a person',
      TRUEMONEY_PERSON,
      {
        bank: 'truemoney',
        amount: '74.00',
        date: '2026-05-15',
        time: '16:30',
        reference: '50012345678901',
        payee: 'MISS SAMPLE RECEI****',
      },
    ],
    [
      'TrueMoney of before, with a balance',
      TRUEMONEY_OLD,
      {
        bank: 'truemoney',
        amount: '40.00',
        date: '2023-12-15',
        time: '22:45',
        payee: 'ด.ช. ตัวอย่าง สมมติ',
      },
    ],
    [
      'CLICX, not the bank of the receiver',
      CLICX,
      {
        bank: 'other',
        amount: '100.00',
        date: '2026-11-15',
        time: '18:46',
        reference: 'D18D263190000000X1R2',
        payee: 'SAMPLE RECEIVER',
      },
    ],
    [
      'Krungthai NEXT in English',
      NEXT,
      {
        bank: 'ktb',
        amount: '50.00',
        date: '2026-11-18',
        time: '08:08',
        reference: 'A1b2c3d4e5f6a7b8c',
        payee: 'MISS SAMPLE RECEIVER',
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

  it('never takes the balance for the amount', () => {
    const text =
      'Transfer to Sample A\n15/12/2026 22:45\nเงินคงเหลือ\n15.00 บาท\nเลขที่อ้างอิง 50012345678901'
    expect(parseSlip(text, null, NOW)).toMatchObject({ amount: null, payee: 'Sample A' })
  })

  it('reads noon and midnight', () => {
    const at = (time: string) => parseSlip(KPLUS.replace('2:06 PM', time), null, NOW)?.time
    expect([at('12:09 PM'), at('12:09 AM'), at('9:15 AM')]).toEqual(['12:09', '00:09', '09:15'])
  })

  it('fills in what the first reading has missed', () => {
    const [first, second] = [parseSlip(KPLUS, null, NOW)!, parseSlip(CLICX, null, NOW)!]
    expect(mergeSlips({ ...first, amount: null, date: null, time: null }, second)).toEqual({
      ...first,
      amount: '100.00',
      date: '2026-11-15',
      time: '18:46',
    })
    expect(mergeSlips(first, second)).toEqual(first)
    expect(mergeSlips(null, second)).toEqual(second)
    expect(mergeSlips(null, null)).toBeNull()
  })

  it('knows TrueMoney by its QR code, not the bank behind it', () => {
    const inner = '0006000001' + '0103025' + '0212APF123456789'
    const outer = `00${inner.length}${inner}5102TH9104ABCD`
    expect(parseSlipCode(outer)).toEqual({ bank: 'truemoney', reference: 'APF123456789' })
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
