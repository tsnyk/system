import { cleanText } from '../discovery/text'

const NAMED: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
}
export function decodeEntities(value: string): string {
  return value.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z]+));/gi, (all, dec, hex, name) => {
    if (name) return NAMED[name.toLowerCase()] ?? all
    const code = dec ? Number(dec) : parseInt(hex, 16)
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all
  })
}

/** The text of a piece of HTML or XML, on one line. */
export const textOf = (markup: string | undefined) =>
  markup === undefined
    ? undefined
    : cleanText(decodeEntities(markup.replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]*>/g, ' ')))

export interface XmlElement {
  attributes: string
  body: string
}

/** Every element of this name, with any namespace prefix. Not for elements that contain themselves. */
export function elements(xml: string, name: string): XmlElement[] {
  const tag = `(?:[\\w-]+:)?${name}`
  const pattern = new RegExp(`<${tag}(\\s[^>]*?)?(?:/>|>([\\s\\S]*?)</${tag}>)`, 'g')
  return [...xml.matchAll(pattern)].map(([, attributes = '', body = '']) => ({ attributes, body }))
}

/** The texts of these elements, without the empty ones. */
export const texts = (xml: string, name: string): string[] =>
  elements(xml, name).flatMap(({ body }) => textOf(body) ?? [])
