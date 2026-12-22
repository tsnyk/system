'use client'

import { ScanDialog as Dialog } from '@/components/scanner/scan-dialog'

import { ISBN_SCAN } from '../isbn-scan'

const TEXT = {
  description: 'Hold the barcode on the back of the book inside the frame.',
  refused:
    'That is a store’s own barcode, not the ISBN. Look for the one that starts with 978 or 979.',
}

/** A button that opens the camera and hands over the ISBN on the back of a book. */
export function ScanDialog(props: { onScan: (isbn13: string) => void; className?: string }) {
  return <Dialog {...props} target={ISBN_SCAN} text={TEXT} />
}
