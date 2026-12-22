import { deflateRawSync } from 'node:zlib'
import { describe, expect, test } from 'vitest'
import { parseStatement } from '@/apps/finance/statements'

const parse = (content: string | Uint8Array, name = 'statement.csv') =>
  parseStatement({
    name,
    bytes: typeof content === 'string' ? new TextEncoder().encode(content) : content,
  })

/** Thai block of Windows-874: U+0E01 is 0xA1. */
const windows874 = (text: string) =>
  Uint8Array.from(text, (c) => {
    const code = c.charCodeAt(0)
    return code < 128 ? code : code - 0x0e00 + 0xa0
  })

const NEWEST_FIRST = `ธนาคารกรุงไทย
เลขที่บัญชี,987-6-54321-0
"ระหว่างวันที่","01/11/2569 - 30/11/2569"

วันที่,เวลา,รายการ,ถอนเงิน,ฝากเงิน,ยอดคงเหลือ,ช่องทาง,รายละเอียด
30/11/2569,10:00,ชำระเงิน,"1,100.00",,900.00,NEXT,"ร้าน ก, สาขา 2"
15/11/2569,18:30,โอนเงิน,500.00,,"2,000.00",NEXT,ข
15/11/2569,09:00,รับโอนเงิน,,"1,500.00","2,500.00",NEXT,ค
01/11/2569,08:00,ฝากเงินสด,,"1,000.00","1,000.00",ATM,ง
`

const AMOUNTS = ['1000.00', '1500.00', '-500.00', '-1100.00']

describe('CSV', () => {
  test('newest first, Buddhist years, quoted values', async () => {
    const s = await parse(NEWEST_FIRST)
    expect(s.warnings).toEqual([])
    expect(s).toMatchObject({
      bank: 'ktb',
      accountLast4: '3210',
      from: '2026-11-01',
      to: '2026-11-30',
      openingBalance: '0.00',
      closingBalance: '900.00',
    })
    expect(s.rows.map((r) => r.amount)).toEqual(AMOUNTS)
    expect(s.rows[3]).toEqual({
      date: '2026-11-30',
      time: '10:00',
      amount: '-1100.00',
      balance: '900.00',
      type: 'ชำระเงิน',
      description: 'ร้าน ก, สาขา 2',
      channel: 'NEXT',
    })
  })

  test('encodings: BOM, UTF-16 and Windows-874', async () => {
    const utf16 = Buffer.from(NEWEST_FIRST, 'utf16le')
    for (const bytes of [
      new TextEncoder().encode('﻿' + NEWEST_FIRST),
      new Uint8Array(Buffer.concat([Buffer.from([0xff, 0xfe]), utf16])),
      windows874(NEWEST_FIRST),
    ]) {
      const s = await parse(bytes)
      expect(s.rows.map((r) => r.amount)).toEqual(AMOUNTS)
      expect(s.rows[0]!.type).toBe('ฝากเงินสด')
    }
  })

  test('newest day first, but oldest row first within a day', async () => {
    const lines = NEWEST_FIRST.split('\n')
    ;[lines[6], lines[7]] = [lines[7]!, lines[6]!]
    const s = await parse(lines.join('\n'))
    expect(s.rows.map((r) => r.amount)).toEqual(AMOUNTS)
    expect(s.warnings).toEqual([])
  })

  test('one amount column: balance, minus signs, DR/CR and wording', async () => {
    const byBalance = await parse(
      'Date;Description;Amount;Balance\n01/12/26;Opening Balance;;100.00\n01/12/26;A;40.00;60.00\n02/12/26;B;5.5;65.5\n',
    )
    expect(byBalance.rows.map((r) => r.amount)).toEqual(['-40.00', '5.50'])
    expect(byBalance.warnings).toEqual([])

    const signed = await parse(
      'Date\tDetails\tAmount\n01 Jan 26\tA\t(99.00)\n02 Jan 26\tB\t1,234.50\n03 Jan 26\tC\t7.00-\n',
    )
    expect(signed.rows.map((r) => [r.date, r.amount])).toEqual([
      ['2026-01-01', '-99.00'],
      ['2026-01-02', '1234.50'],
      ['2026-01-03', '-7.00'],
    ])
    expect(signed.warnings).toEqual([expect.stringContaining('no running balance')])

    const marked = await parse(
      'Date,Debit/Credit,Amount,Details\n01/12/2026,DR,10,A\n02/12/2026,CR,20,B\n',
    )
    expect(marked.rows.map((r) => r.amount)).toEqual(['-10.00', '20.00'])

    const worded = await parse(
      'วันที่,รายการ,จำนวนเงิน\n1 ม.ค. 69,รับโอนเงิน,10.00\n2 ม.ค. 69,โอนเงิน,20.00\n3 ม.ค. 69,ก,30.00\n',
    )
    expect(worded.rows.map((r) => [r.date, r.amount])).toEqual([
      ['2026-01-01', '10.00'],
      ['2026-01-02', '-20.00'],
      ['2026-01-03', '-30.00'],
    ])
    expect(worded.warnings.filter((w) => w.includes('wording only'))).toHaveLength(2)
    expect(worded.warnings.some((w) => w.includes('2026-01-03') && w.includes('not clear'))).toBe(
      true,
    )
  })

  test('rows that cannot be read become warnings', async () => {
    const s = await parse(
      'Date,Details,Withdrawal,Deposit,Balance\n01/12/2026,A,10.00,,90.00\n31/02/2026,B,1.00,,89.00\n,C,5.00,,84.00\n03/12/2026,D,x1,,80.00\n04/12/2026,E,4.00,,76.00\nTotal Withdrawal,,20.00,,\n',
    )
    expect(s.rows).toHaveLength(2)
    expect(s.warnings).toEqual([
      'The row on line 3 has a date that does not exist and was skipped.',
      'The row on line 4 has no readable date and was skipped.',
      'The row on line 5 has no readable amount and was skipped.',
      expect.stringContaining('do not add up on 2026-12-04'),
      expect.stringContaining('gives 20.00 as total withdrawals, but the rows add up to 14.00'),
    ])
  })

  test('files without a statement', async () => {
    await expect(parse('a,b\n1,2\n')).rejects.toMatchObject({ code: 'unsupported' })
    await expect(parse('Date,Amount,Balance\n')).rejects.toMatchObject({ code: 'unreadable' })
    await expect(parse('<html><table></table></html>', 'x.xls')).rejects.toMatchObject({
      code: 'unsupported',
    })
    await expect(parse(new Uint8Array())).rejects.toMatchObject({ code: 'unreadable' })
    await expect(
      parse(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1]), 'x.xls'),
    ).rejects.toMatchObject({ code: 'unsupported', message: expect.stringContaining('CSV') })
    await expect(parse(new Uint8Array(15 * 1024 * 1024 + 1))).rejects.toMatchObject({
      code: 'too-large',
    })
    const many = 'Date,Amount,Balance\n' + '01/12/2026,1.00,1.00\n'.repeat(20_001)
    await expect(parse(many)).rejects.toMatchObject({ code: 'too-large' })
  })
})

/* ---------------- XLSX ---------------- */

function zip(files: Record<string, string>): Uint8Array {
  const local: Buffer[] = []
  const central: Buffer[] = []
  let at = 0
  for (const [name, content] of Object.entries(files)) {
    const data = deflateRawSync(content)
    const head = Buffer.alloc(30)
    head.writeUInt32LE(0x04034b50, 0)
    head.writeUInt16LE(8, 8)
    head.writeUInt32LE(data.length, 18)
    head.writeUInt16LE(name.length, 26)
    const entry = Buffer.alloc(46)
    entry.writeUInt32LE(0x02014b50, 0)
    entry.writeUInt16LE(8, 10)
    entry.writeUInt32LE(data.length, 20)
    entry.writeUInt16LE(name.length, 28)
    entry.writeUInt32LE(at, 42)
    local.push(head, Buffer.from(name), data)
    central.push(entry, Buffer.from(name))
    at += 30 + name.length + data.length
  }
  const directory = Buffer.concat(central)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(Object.keys(files).length, 10)
  end.writeUInt32LE(directory.length, 12)
  end.writeUInt32LE(at, 16)
  return new Uint8Array(Buffer.concat([...local, directory, end]))
}

const cell = (ref: string, value: string | number, style?: number) =>
  typeof value === 'number'
    ? `<c r="${ref}"${style ? ` s="${style}"` : ''}><v>${value}</v></c>`
    : `<c r="${ref}" t="inlineStr"><is><t>${value}</t></is></c>`

const workbook = (sheet: string) =>
  zip({
    'xl/workbook.xml':
      '<workbook xmlns:r="r"><sheets><sheet name="Info" sheetId="1" r:id="rId1"/><sheet name="S" sheetId="2" r:id="rId2"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels':
      '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="/xl/worksheets/sheet2.xml"/></Relationships>',
    'xl/sharedStrings.xml':
      '<sst><si><t>Date</t></si><si><r><t>Bal</t></r><r><t>ance</t></r></si></sst>',
    'xl/styles.xml':
      '<styleSheet><numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy\\ hh:mm"/></numFmts><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="164"/></cellXfs></styleSheet>',
    'xl/worksheets/sheet1.xml': '<worksheet><sheetData><row r="1"/></sheetData></worksheet>',
    'xl/worksheets/sheet2.xml': `<worksheet><sheetData>${sheet}</sheetData></worksheet>`,
  })

describe('XLSX', () => {
  test('date cells, shared strings, gaps, binary fractions', async () => {
    const s = await parse(
      workbook(
        `<row r="1"><c r="A1" t="s"><v>0</v></c>${cell('C1', 'Details')}${cell('D1', 'Withdrawal')}${cell('E1', 'Deposit')}<c r="F1" t="s"><v>1</v></c></row>` +
          `<row r="2">${cell('A2', 46357.5, 1)}${cell('C2', 'A &amp; B')}${cell('D2', 0.1)}${cell('F2', 0.2)}</row>` +
          `<row r="3">${cell('A3', 46358, 1)}${cell('C3', 'C')}${cell('E3', 0.1)}<c r="F3"><f>1+1</f><v>0.30000000000000004</v></c></row>`,
      ),
      'statement.xlsx',
    )
    expect(s.warnings).toEqual([])
    expect(s.rows).toMatchObject([
      { date: '2026-12-01', time: '12:00', amount: '-0.10', balance: '0.20', description: 'A & B' },
      { date: '2026-12-02', time: null, amount: '0.10', balance: '0.30' },
    ])
  })

  test('damaged and other ZIP files', async () => {
    const bytes = workbook('')
    await expect(parse(bytes.slice(0, 200), 'a.xlsx')).rejects.toMatchObject({ code: 'unreadable' })
    await expect(parse(zip({ 'a.txt': 'hello' }), 'a.zip')).rejects.toMatchObject({
      code: 'unsupported',
    })
  })

  test('an unpacked size beyond the limit is refused', async () => {
    const bomb = workbook(' '.repeat(61 * 1024 * 1024))
    expect(bomb.length).toBeLessThan(1024 * 1024)
    await expect(parse(bomb, 'a.xlsx')).rejects.toMatchObject({ code: 'too-large' })
  })
})
