/**
 * Thai text as PDFs deliver it: SARA AM taken apart, marks in the wrong order or behind a stray
 * space, and private-use glyphs of old Windows fonts.
 */

/** U+F700–U+F71A: positioned variants that old Thai fonts keep in the private use area. */
const PRIVATE_USE =
  '\u0E10\u0E34\u0E35\u0E36\u0E37\u0E48\u0E49\u0E4A\u0E4B' +
  '\u0E4C\u0E48\u0E49\u0E4A\u0E4B\u0E4C\u0E0D\u0E31\u0E4D' +
  '\u0E47\u0E48\u0E49\u0E4A\u0E4B\u0E4C\u0E38\u0E39\u0E3A'

export function normalizeText(input: string): string {
  return input
    .replace(/[-]/g, (c) => PRIVATE_USE[c.charCodeAt(0) - 0xf700] ?? '')
    .normalize('NFC')
    .replace(/[​-‍⁠﻿­]/g, '')
    .replace(/[\p{Cc}\s]+/gu, ' ')
    .replace(/[‐-―−]/g, '-')
    .replace(/ +(?=[ัำ-ฺ็-๎])/g, '')
    .replace(/([่-์])([ัิ-ฺ])/g, '$2$1')
    .replace(/ํ([่-๋]?) ?า/g, '$1ำ')
    .replace(/ำ[าำ]+/g, 'ำ')
    .trim()
}

/** For comparing labels: lower case, without spaces, punctuation and Thai marks. */
export function labelKey(input: string): string {
  return normalizeText(input)
    .toLowerCase()
    .replace(/ำ/g, 'า')
    .replace(/[\s.:()'"*_\-ัิ-ฺ็-๎]/g, '')
}

export function joinText(parts: (string | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim()
}
