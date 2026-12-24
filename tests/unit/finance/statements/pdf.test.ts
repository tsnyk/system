import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import { parseStatement } from '@/apps/finance/statements'
import { writePdf, type Text } from './pdf-writer'

// Everything here is invented: names, numbers, positions.

const parse = (pages: Text[][], password?: string) =>
  parseStatement({ name: 'statement.pdf', bytes: writePdf(pages), password })

const at = (y: number, ...cells: [x: number, text: string, right?: 'right'][]): Text[] =>
  cells.map(([x, text, right]) => ({ x, y, text, right: right === 'right' }))

/* ---------------- Kasikornbank ---------------- */

const kbankFrame: Text[] = [
  ...at(40, [40, 'ธนาคารกสิกรไทย KASIKORNBANK']),
  ...at(55, [330, 'เลขที่บัญชีเงินฝาก'], [450, '123-4-56789-0']),
  ...at(67, [330, 'รอบระหว่างวันที่'], [450, '01/11/2026 - 30/11/2026']),
]
const kbankSummary: Text[] = [
  ...at(79, [330, 'ยอดยกไป'], [540, '3,130.00', 'right']),
  ...at(95, [330, 'รวมถอนเงิน 3 รายการ'], [540, '1,370.00', 'right']),
  ...at(107, [330, 'รวมฝากเงิน 2 รายการ'], [540, '2,500.00', 'right']),
]
const kbankHeading: Text[] = [
  ...at(131, [95, 'เวลา/'], [310, 'ยอดคงเหลือ']),
  ...at(
    140,
    [62, 'วันที่'],
    [140, 'รายการ'],
    [220, 'ถอนเงิน / ฝากเงิน'],
    [380, 'ช่องทาง'],
    [480, 'รายละเอียด'],
  ),
  ...at(149, [92, 'วันที่มีผล'], [318, '(บาท)']),
]
/** withdrawals end at 262, deposits at 298 */
const kbankRow = (
  y: number,
  date: string,
  time: string,
  type: string,
  amount: string,
  balance: string,
  channel: string,
  details: string,
): Text[] =>
  at(
    y,
    [59, date],
    [95, time],
    [127, type],
    [amount.startsWith('+') ? 298 : 262, amount.replace('+', ''), 'right'],
    [350, balance, 'right'],
    [356, channel],
    [433, details],
  )
const kbankPages = (change: (rows: Text[]) => Text[] = (rows) => rows): Text[][] => [
  [
    ...kbankFrame,
    ...kbankSummary,
    ...kbankHeading,
    ...at(165, [59, '01-11-26'], [127, 'ยอดยกมา'], [350, '2,000.00', 'right']),
    ...change([
      ...kbankRow(
        177,
        '02-11-26',
        '09:15',
        'ชำระเงิน',
        '120.00',
        '1,880.00',
        'K PLUS',
        'เพื่อชำระ Ref X1234 ร้านหนังสือ',
      ),
      ...at(187, [433, 'ตัวอย่าง จำกัด']),
      ...kbankRow(
        199,
        '02-11-26',
        '18:40',
        'รับโอนเงิน',
        '+2,000.00',
        '3,880.00',
        'K PLUS',
        'จาก X9876 นาย สมมติ ทดสอบ',
      ),
      ...kbankRow(
        211,
        '15-11-26',
        '12:00',
        'โอนเงิน',
        '1,000.00',
        '2,880.00',
        'Internet/Mobile Across Banks',
        'ไป X5555',
      ),
    ]),
    ...at(800, [59, 'ออกโดยระบบอัตโนมัติ'], [500, 'หน้า 1/2']),
  ],
  [
    ...kbankFrame,
    ...kbankHeading,
    ...at(165, [59, '15-11-26'], [127, 'ยอดยกมา'], [350, '2,880.00', 'right']),
    ...kbankRow(177, '20-11-26', '08:00', 'ชำระเงิน', '250.00', '2,630.00', 'K PLUS', 'ร้านกาแฟ'),
    ...kbankRow(
      189,
      '30-11-26',
      '23:59',
      'รับดอกเบี้ยเงินฝาก',
      '+500.00',
      '3,130.00',
      'โอนเข้า/หักบัญชีอัตโนมัติ',
      '-',
    ),
    ...at(800, [59, 'ออกโดยระบบอัตโนมัติ'], [500, 'หน้า 2/2']),
  ],
]

describe('Kasikornbank PDF', () => {
  test('shared in/out column, three-line heading, wrapped text, page break', async () => {
    const s = await parse(kbankPages())
    expect(s.warnings).toEqual([])
    expect(s).toMatchObject({
      bank: 'kbank',
      accountLast4: '7890',
      currency: 'THB',
      from: '2026-11-01',
      to: '2026-11-30',
      openingBalance: '2000.00',
      closingBalance: '3130.00',
    })
    expect(s.rows.map((r) => r.amount)).toEqual([
      '-120.00',
      '2000.00',
      '-1000.00',
      '-250.00',
      '500.00',
    ])
    expect(s.rows[0]).toEqual({
      date: '2026-11-02',
      time: '09:15',
      amount: '-120.00',
      balance: '1880.00',
      type: 'ชำระเงิน',
      description: 'เพื่อชำระ Ref X1234 ร้านหนังสือ ตัวอย่าง จำกัด',
      channel: 'K PLUS',
    })
    expect(s.rows[2]).toMatchObject({
      channel: 'Internet/Mobile Across Banks',
      description: 'ไป X5555',
    })
    expect(s.rows[4]!.description).toBe('')
    expect(JSON.stringify(s)).not.toContain('56789')
  })

  test('without an opening balance the position of the first amount decides', async () => {
    const [first, second] = kbankPages()
    const s = await parse([first!.filter((t) => t.y !== 165), second!])
    expect(s.rows[0]!.amount).toBe('-120.00')
    expect(s.openingBalance).toBe('2000.00')
    expect(s.warnings).toEqual([])
  })

  test('a wrong balance is reported with its date', async () => {
    const s = await parse(
      kbankPages((rows) =>
        rows.map((t) => (t.text === '3,880.00' ? { ...t, text: '3,870.00' } : t)),
      ),
    )
    expect(s.rows.map((r) => r.amount).slice(0, 3)).toEqual(['-120.00', '2000.00', '-1000.00'])
    expect(s.warnings).toContain(
      'The balances do not add up on 2026-11-02: the amount is 2,000.00 but the balance changes by +1,990.00.',
    )
    expect(s.warnings.some((w) => w.includes('2026-11-15'))).toBe(true)
  })

  test('a missing row shows in the totals, the balances and the page carry', async () => {
    const s = await parse(kbankPages((rows) => rows.filter((t) => t.y !== 211)))
    expect(s.warnings).toEqual([
      expect.stringContaining('brought forward on page 2'),
      expect.stringContaining('do not add up on 2026-11-20'),
      'The statement gives 1,370.00 as total withdrawals, but the rows add up to 370.00.',
      'The statement counts 3 withdrawals, but 2 were read.',
    ])
  })

  test('a row without a readable amount is reported, not dropped silently', async () => {
    const s = await parse(
      kbankPages((rows) =>
        rows.map((t) => (t.text === '1,000.00' ? { ...t, text: '1,0?0.00' } : t)),
      ),
    )
    expect(s.rows).toHaveLength(4)
    expect(s.warnings[0]).toBe(
      'A line of 2026-11-15 on page 1 has no readable amount and was skipped.',
    )
  })
})

/* ---------------- Krungthai ---------------- */

const ktbHeading = at(
  120,
  [40, 'วันที่/เวลา'],
  [105, 'รายการ'],
  [190, 'รายละเอียด/หมายเลขเช็ค'],
  [330, 'รายการถอน'],
  [400, 'รายการฝาก'],
  [470, 'ยอดเงินคงเหลือ'],
  [545, 'สาขา'],
)
const ktbRow = (
  y: number,
  date: string,
  time: string,
  type: string,
  details: string,
  out: string,
  into: string,
  balance: string,
): Text[] => [
  ...at(
    y,
    [40, date],
    [100, type],
    [180, details],
    [375, out, 'right'],
    [445, into, 'right'],
    [530, balance, 'right'],
    [550, '0123'],
  ).filter((t) => t.text),
  ...at(y + 10, [40, time]),
]
const ktbFrame = [
  ...at(40, [40, 'ธนาคารกรุงไทย จำกัด (มหาชน)']),
  ...at(60, [40, 'เลขที่บัญชี'], [120, '987-6-54321-0'], [300, 'รหัสสาขา'], [360, '0123']),
  ...at(72, [40, 'ระหว่างวันที่'], [120, '01/11/2569 - 30/11/2569']),
]

describe('Krungthai PDF', () => {
  test('own columns, time below the date, Buddhist years, figures in the text, totals', async () => {
    const s = await parse([
      [
        ...ktbFrame,
        ...ktbHeading,
        ...ktbRow(
          140,
          '07/11/69',
          '13:02',
          'เงินโอนเข้า (IORSDT)',
          'จาก KBANK X1111',
          '',
          '5,000.00',
          '5,000.03',
        ),
        ...ktbRow(
          165,
          '08/11/69',
          '02:13',
          'ชำระค่าสินค้า',
          'Future Amount: 4405.71',
          '4,405.71',
          '',
          '594.32',
        ),
        ...at(175, [180, 'Tran: MASEC ร้านตัวอย่าง']),
        ...ktbRow(200, '30/11/69', '23:00', 'ดอกเบี้ย/ภาษี', '-', '0.50', '10.00', '603.82'),
        ...at(240, [100, 'รายการถอนทั้งหมด 2'], [375, '4,406.21', 'right']),
        ...at(252, [100, 'รายการฝากทั้งหมด 2'], [445, '5,010.00', 'right']),
      ],
    ])
    expect(s.warnings).toEqual([])
    expect(s).toMatchObject({
      bank: 'ktb',
      accountLast4: '3210',
      from: '2026-11-01',
      to: '2026-11-30',
      openingBalance: '0.03',
      closingBalance: '603.82',
    })
    expect(s.rows.map((r) => [r.date, r.time, r.amount, r.balance])).toEqual([
      ['2026-11-07', '13:02', '5000.00', '5000.03'],
      ['2026-11-08', '02:13', '-4405.71', '594.32'],
      ['2026-11-30', '23:00', '10.00', null],
      ['2026-11-30', '23:00', '-0.50', '603.82'],
    ])
    expect(s.rows[1]).toMatchObject({
      type: 'ชำระค่าสินค้า',
      description: 'Future Amount: 4405.71 Tran: MASEC ร้านตัวอย่าง',
      channel: '0123',
    })
  })

  test('an amount in the wrong column follows the balance and is reported', async () => {
    const s = await parse([
      [
        ...ktbFrame,
        ...ktbHeading,
        ...ktbRow(140, '07/11/69', '13:02', 'โอนเข้า', 'ก', '', '100.00', '100.00'),
        ...ktbRow(165, '08/11/69', '10:00', 'โอนออก', 'ข', '', '40.00', '60.00'),
      ],
    ])
    expect(s.rows[1]!.amount).toBe('-40.00')
    expect(s.warnings).toEqual([
      expect.stringContaining('the balance was followed (first on 2026-11-08)'),
    ])
  })
})

/* ---------------- Others ---------------- */

describe('other PDFs', () => {
  test('SCB: date and time in one run, DESC lines, heading in two languages', async () => {
    const row = (
      y: number,
      when: string,
      code: string,
      x: number,
      amount: string,
      balance: string,
      text: string,
    ) => [
      ...at(
        y,
        [30, when],
        [105, code],
        [140, 'ENET'],
        [x, amount, 'right'],
        [360, balance, 'right'],
        [368, 'DESC :'],
        [400, text],
      ),
      ...at(y + 10, [368, 'DESC :'], [400, '-']),
    ]
    const s = await parse([
      [
        ...at(40, [40, 'ธนาคารไทยพาณิชย์ จำกัด (มหาชน)']),
        ...at(60, [350, 'เลขที่บัญชี'], [430, '111-222333-4']),
        ...at(72, [350, 'วันที่'], [430, '01/10/2026 - 31/10/2026']),
        ...at(
          100,
          [40, 'Date'],
          [80, 'Time'],
          [108, 'Code'],
          [142, 'Channel'],
          [220, 'Debit/Credit'],
          [310, 'Balance/Baht'],
          [440, 'Description/Note'],
        ),
        ...at(
          110,
          [40, 'วันที่'],
          [80, 'เวลา/รายการ'],
          [142, 'ช่องทาง'],
          [220, 'ถอน/ฝาก'],
          [310, 'ยอดคงเหลือ'],
          [440, 'คำอธิบาย'],
        ),
        ...at(122, [368, 'ยอดเงินคงเหลือยกมา (BALANCE BROUGHT FORWARD)'], [360, '1,000.00', 'right']),
        ...row(136, '01/10/26 10:00', 'X2', 250, '300.00', '700.00', 'จ่ายบิล ร้านสมมติ'),
        ...row(158, '05/10/26 11:30', 'X1', 290, '50.25', '750.25', 'รับโอนจาก KBANK x1234'),
        ...at(200, [100, 'TOTAL AMOUNTS (Debit)'], [250, '300.00', 'right']),
        ...at(212, [100, 'TOTAL AMOUNTS (Credit)'], [290, '50.25', 'right']),
        ...at(224, [100, 'TOTAL ITEMS'], [250, '1', 'right'], [290, '1', 'right']),
      ],
    ])
    expect(s.warnings).toEqual([])
    expect(s).toMatchObject({ bank: 'scb', accountLast4: '3334', openingBalance: '1000.00' })
    expect(s.rows).toMatchObject([
      {
        date: '2026-10-01',
        time: '10:00',
        amount: '-300.00',
        type: 'X2',
        channel: 'ENET',
        description: 'จ่ายบิล ร้านสมมติ',
      },
      { date: '2026-10-05', time: '11:30', amount: '50.25', type: 'X1' },
    ])
  })

  test('ttb: newest first, Thai month names, signed amounts', async () => {
    const row = (
      y: number,
      date: string,
      time: string,
      type: string,
      amount: string,
      balance: string,
    ) =>
      at(
        y,
        [30, date],
        [80, time],
        [110, type],
        [205, 'ttb touch'],
        [355, amount, 'right'],
        [430, balance, 'right'],
        [440, 'รายละเอียดย่อย'],
      )
    const s = await parse([
      [
        ...at(40, [40, 'ทีเอ็มบีธนชาต ttb'], [300, '222-3-44444-5']),
        ...at(60, [40, '1 ต.ค. 69 - 31 ต.ค. 69']),
        ...at(
          100,
          [35, 'วันที่'],
          [80, 'เวลา'],
          [130, 'รายการ'],
          [210, 'ช่องทาง'],
          [310, 'จำนวนเงิน'],
          [385, 'ยอดคงเหลือ'],
          [450, 'รายละเอียด'],
        ),
        ...row(120, '13 ต.ค. 69', '20:00', 'โอนเงิน', '-200.00', '1,800.00'),
        ...row(135, '13 ต.ค. 69', '09:00', 'รับโอนเงิน', '+1,000.00', '2,000.00'),
        ...row(150, '2 ต.ค. 69', '12:00', 'ถอนเงินสด', '-500.00', '1,000.00'),
      ],
    ])
    expect(s.warnings).toEqual([])
    expect(s).toMatchObject({
      bank: 'ttb',
      accountLast4: '4445',
      from: '2026-10-01',
      openingBalance: '1500.00',
      closingBalance: '1800.00',
    })
    expect(s.rows.map((r) => [r.date, r.amount])).toEqual([
      ['2026-10-02', '-500.00'],
      ['2026-10-13', '1000.00'],
      ['2026-10-13', '-200.00'],
    ])
  })

  test('Bangkok Bank: B/F row, day-first dates, no times, totals', async () => {
    const heading = (y: number) =>
      at(
        y,
        [45, 'Date'],
        [110, 'Particulars'],
        [200, 'Chq.No.'],
        [262, 'Withdrawal'],
        [345, 'Deposit'],
        [430, 'Balance'],
        [500, 'Via'],
      )
    const row = (
      y: number,
      date: string,
      text: string,
      x: number,
      amount: string,
      balance: string,
    ) =>
      at(y, [40, date], [90, text], [x, amount, 'right'], [465, balance, 'right'], [495, 'mPhone'])
    const page = [
      ...at(40, [40, 'Bangkok Bank Public Company Limited']),
      ...at(
        55,
        [40, 'Account No. 111-2-33333-4'],
        [300, 'Statement Period 01/11/2026 - 30/11/2026'],
      ),
      ...heading(90),
      ...at(105, [40, '01/11/26'], [90, 'B/F'], [465, '500.00', 'right']),
      ...row(117, '03/11/26', 'TRF. PROMPTPAY', 385, '1,250.75', '1,750.75'),
      ...row(129, '04/11/26', 'PMT. FOR GOODS', 305, '750.75', '1,000.00'),
      ...at(160, [90, 'Total No. of Debits 1'], [305, '750.75', 'right']),
      ...at(172, [90, 'Total No. of Credits 1'], [385, '1,250.75', 'right']),
    ]
    const s = await parse([page])
    expect(s.warnings).toEqual([])
    expect(s).toMatchObject({ bank: 'bbl', accountLast4: '3334', openingBalance: '500.00' })
    expect(s.rows).toMatchObject([
      { amount: '1250.75', type: 'TRF. PROMPTPAY', channel: 'mPhone' },
      { amount: '-750.75', type: 'PMT. FOR GOODS', time: null },
    ])

    const stray = await parse([[...row(70, '02/11/26', 'X', 305, '1.00', '499.00'), ...page]])
    expect(stray.warnings[0]).toContain('outside the table on page 1')
  })

  test('unreadable headings: the balances prove the columns, or the file is refused', async () => {
    const rows = (balances: string[]) => [
      ...at(40, [40, 'Bangkok Bank']),
      ...at(100, [40, '▓▓▓'], [120, '▓▓'], [300, '▓▓▓']),
      ...balances.flatMap((balance, i) =>
        at(
          120 + i * 12,
          [40, `0${i + 1}/11/26`],
          [120, 'TRF'],
          [320, '10.00', 'right'],
          [420, balance, 'right'],
        ),
      ),
    ]
    const s = await parse([rows(['110.00', '100.00', '110.00', '120.00'])])
    expect(s.rows.map((r) => r.amount).slice(1)).toEqual(['-10.00', '10.00', '10.00'])
    expect(s.warnings).toHaveLength(2) // guessed columns, first direction from the wording
    await expect(parse([rows(['110.00', '7.00', '95.00', '12.00'])])).rejects.toMatchObject({
      code: 'unsupported',
    })
  })
})

describe('files that cannot be read', () => {
  const fixture = async (name: string) =>
    new Uint8Array(await readFile(path.join(import.meta.dirname, '../../../fixtures/finance', name)))

  test.each(['kbank-aes256.pdf', 'kbank-rc4.pdf'])(
    'password: %s',
    async (name) => {
      const bytes = await fixture(name)
      const open = (password?: string) => parseStatement({ name, bytes, password })
      await expect(open()).rejects.toMatchObject({
        code: 'password',
        message: expect.stringContaining('is protected'),
      })
      await expect(open('')).rejects.toMatchObject({
        message: expect.stringContaining('is protected'),
      })
      await expect(open('31121999')).rejects.toMatchObject({
        code: 'password',
        message: expect.stringContaining('does not open'),
      })
      const s = await open('01011990')
      expect(s).toMatchObject({ bank: 'kbank', closingBalance: '3130.00', warnings: [] })
      expect(s.rows).toHaveLength(5)
    },
    30_000,
  )

  test('a scan, a letter and a damaged file', async () => {
    await expect(parse([[]])).rejects.toMatchObject({ code: 'unreadable' })
    const letter = Array.from({ length: 8 }, (_, i) => at(40 + i * 12, [40, 'Dear customer']))
    await expect(parse([letter.flat()])).rejects.toMatchObject({ code: 'unsupported' })
    const bytes = new TextEncoder().encode('%PDF-1.7\nnothing useful')
    await expect(parseStatement({ name: 'x.pdf', bytes })).rejects.toMatchObject({
      code: 'unreadable',
    })
  })

  test('too many pages', async () => {
    await expect(parse(Array.from({ length: 201 }, () => []))).rejects.toMatchObject({
      code: 'too-large',
    })
  })
})
