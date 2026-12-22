import type { ScanTarget } from '@/components/scanner/scan'

/** The last digit of an EAN-8, UPC-A or EAN-13, from the ones before it. */
function checkDigit(digits: string): number {
  let sum = 0
  for (let i = 0; i < digits.length; i++) {
    // Counted from the right, the weights are 3, 1, 3, …
    sum += Number(digits.at(-1 - i)) * (i % 2 === 0 ? 3 : 1)
  }
  return (10 - (sum % 10)) % 10
}

const digitsOf = (text: string) => text.normalize('NFKC').replace(/[\s\-‐‑‒–—]/g, '')

const LENGTHS = [8, 12, 13]

/**
 * EAN-13, EAN-8, UPC-A or ISBN-13 with a valid check digit, otherwise null. UPC-A becomes the
 * EAN-13 it is (with a 0 in front), so that both ways to write it are the same number.
 */
export function normalizeBarcode(text: string): string | null {
  const digits = digitsOf(text)
  if (!/^\d+$/.test(digits) || !LENGTHS.includes(digits.length)) return null
  if (/^0+$/.test(digits)) return null
  if (checkDigit(digits.slice(0, -1)) !== Number(digits.at(-1))) return null
  return digits.length === 12 ? `0${digits}` : digits
}

/** Looks like a complete barcode, but the check digit says that a digit is wrong. */
export function hasTypo(text: string): boolean {
  const digits = digitsOf(text)
  return (
    /^\d+$/.test(digits) && LENGTHS.includes(digits.length) && normalizeBarcode(digits) === null
  )
}

export const PRODUCT_SCAN: ScanTarget = {
  formats: ['EAN13', 'EAN8', 'UPCA'],
  accept: normalizeBarcode,
}
