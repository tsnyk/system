import { LIMITS, StatementError } from './errors'
import { headingRole, isHeading, type Role } from './table'

/** Text of a CSV file in the encodings Thai banks and Excel write; null if it is not text. */
export function decodeText(bytes: Uint8Array): string | null {
  const decode = (encoding: string, fatal = false) =>
    new TextDecoder(encoding, { fatal }).decode(bytes)
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return decode('utf-16le')
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return decode('utf-16be')
  const head = bytes.subarray(0, 4000)
  const zeros = [0, 0]
  head.forEach((byte, i) => {
    if (byte === 0) zeros[i % 2]!++
  })
  if (zeros[0]! + zeros[1]! > 0) {
    // UTF-16 without a byte order mark: the high byte of digits, commas and line ends is zero
    if (zeros[1]! > head.length / 10 && zeros[0]! === 0) return decode('utf-16le')
    if (zeros[0]! > head.length / 10 && zeros[1]! === 0) return decode('utf-16be')
    return null
  }
  if (head.filter((b) => b < 32 && b !== 9 && b !== 10 && b !== 13).length > 2) return null
  try {
    return decode('utf-8', true)
  } catch {
    return decode('windows-874')
  }
}

function parseDelimited(text: string, delimiter: string, maxRows = Infinity): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  let pieces = 0
  const endCell = () => {
    // Excel's way to keep leading zeros: ="0123"
    row.push(cell.replace(/^=(?=.)/, '').slice(0, LIMITS.textLength))
    cell = ''
    if (++pieces > LIMITS.pieces) throw tooLarge()
  }
  for (let i = 0; i < text.length && rows.length < maxRows; i++) {
    const c = text[i]!
    if (quoted) {
      if (c !== '"') cell += c
      else if (text[i + 1] === '"') cell += text[++i]
      else quoted = false
    } else if (c === '"' && (cell === '' || cell === '=')) quoted = true
    else if (c === delimiter) endCell()
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      endCell()
      rows.push(row)
      row = []
    } else cell += c
  }
  if (cell || row.length) {
    endCell()
    rows.push(row)
  }
  return rows
}

function tooLarge(): StatementError {
  return new StatementError('too-large', 'This file is too large. Export a shorter period.')
}

export function parseCsv(text: string): string[][] {
  const usable = (delimiter: string) =>
    parseDelimited(text.slice(0, 200_000), delimiter, 200).some((row) =>
      isHeading(new Set(row.map(headingRole).filter((role): role is Role => role !== null))),
    )
  const delimiter = [',', '\t', ';', '|'].find(usable)
  return parseDelimited(text, delimiter ?? ',')
}
