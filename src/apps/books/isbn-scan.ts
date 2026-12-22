import type { ScanTarget } from '@/components/scanner/scan'

import { validateIsbn } from './isbn'

/** Only ISBNs: a shop's own barcode next to one is refused. */
export const ISBN_SCAN: ScanTarget = {
  formats: ['EAN13'],
  accept: (code) => validateIsbn(code).isbn13,
}
