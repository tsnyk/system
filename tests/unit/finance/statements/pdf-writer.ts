/**
 * A tiny PDF writer for synthetic statements. The font is not embedded; its codes are Unicode
 * values and a ToUnicode map says so, which is all text extraction needs.
 */
export interface Text {
  x: number
  /** from the top of the page */
  y: number
  text: string
  /** `x` is the right edge */
  right?: boolean
  size?: number
}

const isMark = (c: string) => /[ัิ-ฺ็-๎]/.test(c)
export const textWidth = (text: string, size = 8) =>
  [...text].filter((c) => !isMark(c)).length * 0.5 * size

const hex = (n: number) => n.toString(16).padStart(4, '0')

function toUnicode(): string {
  const ranges = Array.from({ length: 256 }, (_, i) => i * 256)
  const blocks = [0, 100, 200].map((from) => {
    const part = ranges.slice(from, from + 100)
    return `${part.length} beginbfrange\n${part
      .map((r) => `<${hex(r)}> <${hex(r + 255)}> <${hex(r)}>`)
      .join('\n')}\nendbfrange`
  })
  return `/CIDInit /ProcSet findresource begin 12 dict begin begincmap
/CMapName /X def /CMapType 2 def
1 begincodespacerange <0000> <ffff> endcodespacerange
${blocks.join('\n')}
endcmap end end`
}

export function writePdf(pages: Text[][]): Uint8Array {
  const objects: string[] = []
  const add = (body: string) => objects.push(body)
  const stream = (body: string) => `<< /Length ${body.length} >>\nstream\n${body}\nendstream`
  const pageId = (i: number) => 7 + i * 2
  add('<< /Type /Catalog /Pages 2 0 R >>')
  add(
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${pageId(i)} 0 R`).join(' ')}] >>`,
  )
  add(
    '<< /Type /Font /Subtype /Type0 /BaseFont /Invented /Encoding /Identity-H /DescendantFonts [4 0 R] /ToUnicode 6 0 R >>',
  )
  const zero = '[0]'
  add(
    `<< /Type /Font /Subtype /CIDFontType2 /BaseFont /Invented /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor 5 0 R /DW 500 /CIDToGIDMap /Identity /W [${0x0e31} ${zero} ${0x0e34} ${0x0e3a} 0 ${0x0e47} ${0x0e4e} 0] >>`,
  )
  add(
    '<< /Type /FontDescriptor /FontName /Invented /Flags 4 /FontBBox [0 -200 1000 800] /ItalicAngle 0 /Ascent 800 /Descent -200 /CapHeight 700 /StemV 80 >>',
  )
  add(stream(toUnicode()))
  pages.forEach((texts, i) => {
    add(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F 3 0 R >> >> /Contents ${pageId(i) + 1} 0 R >>`,
    )
    add(
      stream(
        texts
          .map(({ x, y, text, right, size = 8 }) => {
            const left = right ? x - textWidth(text, size) : x
            const codes = Array.from({ length: text.length }, (_, k) => hex(text.charCodeAt(k)))
            return `BT /F ${size} Tf 1 0 0 1 ${left.toFixed(2)} ${(842 - y).toFixed(2)} Tm <${codes.join('')}> Tj ET`
          })
          .join('\n'),
      ),
    )
  })
  let body = '%PDF-1.7\n'
  const offsets = objects.map((object, i) => {
    const at = body.length
    body += `${i + 1} 0 obj\n${object}\nendobj\n`
    return at
  })
  const xref = body.length
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets
    .map((at) => `${String(at).padStart(10, '0')} 00000 n \n`)
    .join('')}trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`
  return new Uint8Array(Buffer.from(body, 'latin1'))
}
