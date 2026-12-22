/**
 * Just enough XLSX to read the values of a sheet: a ZIP of XML files. Only the parts that are
 * needed are unpacked, each with a size limit; formulas are ignored (their stored result is read).
 */
import { inflateRawSync } from 'node:zlib'
import { LIMITS, StatementError } from './errors'

const MAX_PART = 60 * 1024 * 1024
const MAX_SHEETS = 10
const MAX_COLUMNS = 200

const damaged = () =>
  new StatementError('unreadable', 'This Excel file is damaged. Try saving it as CSV.')

function openZip(bytes: Uint8Array): (name: string) => string | null {
  const zip = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const end = zip.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'))
  if (end < 0 || end + 22 > zip.length) throw damaged()
  const parts = new Map<string, { method: number; size: number; at: number }>()
  let at = zip.readUInt32LE(end + 16)
  for (let n = Math.min(zip.readUInt16LE(end + 10), 2000); n > 0; n--) {
    if (at + 46 > zip.length || zip.readUInt32LE(at) !== 0x02014b50) throw damaged()
    const nameLength = zip.readUInt16LE(at + 28)
    parts.set(zip.toString('utf8', at + 46, at + 46 + nameLength), {
      method: zip.readUInt16LE(at + 10),
      size: zip.readUInt32LE(at + 20),
      at: zip.readUInt32LE(at + 42),
    })
    at += 46 + nameLength + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32)
  }
  return (name) => {
    const part = parts.get(name)
    if (!part) return null
    if (part.at + 30 > zip.length) throw damaged()
    const data = part.at + 30 + zip.readUInt16LE(part.at + 26) + zip.readUInt16LE(part.at + 28)
    const packed = zip.subarray(data, data + part.size)
    if (part.method === 0) return packed.toString('utf8')
    if (part.method !== 8) throw damaged()
    try {
      return inflateRawSync(packed, { maxOutputLength: MAX_PART }).toString('utf8')
    } catch (error) {
      if ((error as { code?: string }).code === 'ERR_BUFFER_TOO_LARGE')
        throw new StatementError(
          'too-large',
          'This Excel file is too large. Export a shorter period.',
        )
      throw damaged()
    }
  }
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const decodeXml = (text: string) =>
  text.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|(\w{2,4}));/gi, (all, hex, dec, name) => {
    if (name) return ENTITIES[name as string] ?? all
    const code = hex ? parseInt(hex as string, 16) : Number(dec)
    return code <= 0x10ffff ? String.fromCodePoint(code) : ''
  })

const attribute = (tag: string, name: string) =>
  new RegExp(`(?:^|\\s)(?:\\w+:)?${name}="([^"]*)"`).exec(tag)?.[1]

/** Elements by name, without nesting: [attributes, content]. Scans once, never backtracks. */
function* elements(xml: string, name: string): Generator<[string, string]> {
  const open = new RegExp(`<((?:\\w+:)?${name})(?=[\\s/>])([^<>]*)>`, 'g')
  for (let m = open.exec(xml); m; m = open.exec(xml)) {
    if (m[2]!.endsWith('/')) {
      yield [m[2]!, '']
      continue
    }
    const close = xml.indexOf(`</${m[1]}>`, open.lastIndex)
    if (close < 0) return
    yield [m[2]!, xml.slice(open.lastIndex, close)]
    open.lastIndex = close
  }
}

/** Text of <t> elements, without phonetic hints. */
const textOf = (xml: string) => {
  let text = ''
  for (const [, part] of elements(
    xml.replace(/<(?:\w+:)?rPh\b[^]{0,2000}?<\/(?:\w+:)?rPh>/g, ''),
    't',
  ))
    text += decodeXml(part)
  return text
}

/** Which cell styles show a number as a date or time. */
function dateStyles(xml: string | null): boolean[] {
  if (!xml) return []
  const custom = new Map<number, boolean>()
  for (const [tag] of elements(xml, 'numFmt')) {
    const code = decodeXml(attribute(tag, 'formatCode') ?? '').replace(
      /"[^"]*"|\[[^\]]*\]|\\./g,
      '',
    )
    custom.set(Number(attribute(tag, 'numFmtId')), /[dmyhsวปดช]/i.test(code))
  }
  const [cellXfs] = elements(xml, 'cellXfs')
  return [...elements(cellXfs?.[1] ?? '', 'xf')].map(([tag]) => {
    const id = Number(attribute(tag, 'numFmtId') ?? 0)
    return (
      custom.get(id) ??
      ((id >= 14 && id <= 22) ||
        (id >= 27 && id <= 36) ||
        (id >= 45 && id <= 58) ||
        (id >= 71 && id <= 81))
    )
  })
}

function serialToText(serial: number, epoch1904: boolean): string {
  const ms = Math.round((serial + (epoch1904 ? 1462 : 0) - 25569) * 86_400) * 1000
  if (!(serial >= 0 && serial < 200_000)) return String(serial)
  const iso = new Date(ms).toISOString()
  const time = iso.slice(11, 19)
  if (serial < 1) return time
  return serial % 1 ? `${iso.slice(0, 10)} ${time}` : iso.slice(0, 10)
}

/** Stored as binary fractions: 0.1 + 0.2 is written "0.30000000000000004". */
function numberToText(raw: string): string {
  const n = Number(raw)
  if (!Number.isFinite(n) || /^-?\d+(?:\.\d{1,2})?$/.test(raw)) return raw
  const rounded = n.toFixed(2)
  return Math.abs(Number(rounded) - n) < 1e-6 ? rounded : raw
}

function columnIndex(reference: string | undefined): number | null {
  const letters = /^[A-Z]{1,3}/.exec(reference ?? '')?.[0]
  if (!letters) return null
  return [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1
}

/** The sheets of a workbook as tables of text. */
export function readXlsx(bytes: Uint8Array): string[][][] {
  const part = openZip(bytes)
  const workbook = part('xl/workbook.xml')
  if (!workbook)
    throw new StatementError(
      'unsupported',
      'This file type is not supported. Use the PDF of your bank, a CSV or an Excel file (.xlsx).',
    )
  const epoch1904 = /<(?:\w+:)?workbookPr\b[^>]*date1904="(?:1|true)"/.test(workbook)
  const targets = new Map(
    [...elements(part('xl/_rels/workbook.xml.rels') ?? '', 'Relationship')].map(([tag]) => [
      attribute(tag, 'Id'),
      attribute(tag, 'Target') ?? '',
    ]),
  )
  const strings = [...elements(part('xl/sharedStrings.xml') ?? '', 'si')].map(([, xml]) =>
    textOf(xml).slice(0, LIMITS.textLength),
  )
  const isDate = dateStyles(part('xl/styles.xml'))

  let pieces = 0
  const sheets: string[][][] = []
  for (const [tag] of [...elements(workbook, 'sheet')].slice(0, MAX_SHEETS)) {
    const id = /\s\w+:id="([^"]*)"/.exec(tag)?.[1]
    const target = targets.get(id) ?? ''
    const xml = part(target.startsWith('/') ? target.slice(1) : `xl/${target}`)
    if (!xml) continue
    const rows: string[][] = []
    for (const [, rowXml] of elements(xml, 'row')) {
      const row: string[] = []
      for (const [cellTag, cellXml] of elements(rowXml, 'c')) {
        if (++pieces > LIMITS.pieces)
          throw new StatementError(
            'too-large',
            'This Excel file is too large. Export a shorter period.',
          )
        const index = columnIndex(attribute(cellTag, 'r')) ?? row.length
        if (index >= MAX_COLUMNS || !cellXml) continue
        while (row.length < index) row.push('')
        const kind = attribute(cellTag, 't')
        const [stored] = elements(cellXml, 'v')
        const raw = decodeXml(stored?.[1] ?? '')
        if (kind === 's') row[index] = strings[Number(raw)] ?? ''
        else if (kind === 'inlineStr') row[index] = textOf(cellXml).slice(0, LIMITS.textLength)
        else if (kind || !raw) row[index] = raw.slice(0, LIMITS.textLength)
        else if (isDate[Number(attribute(cellTag, 's') ?? 0)])
          row[index] = serialToText(Number(raw), epoch1904)
        else row[index] = numberToText(raw)
      }
      rows.push(row)
    }
    sheets.push(rows)
  }
  return sheets
}
