'use client'

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Kbd } from '@/components/ui/kbd'

const SHORTCUTS: [keys: string[], what: string][] = [
  [['←', '→'], 'Previous and next'],
  [['+', '−', 'Z'], 'Zoom in, out, whole photo'],
  [['I'], 'Details'],
  [['F'], 'Favorite'],
  [['Shift', 'A'], 'Archive'],
  [['L'], 'Add to an album'],
  [['T'], 'Add tags'],
  [['1', '…', '5'], 'Stars (0 takes them away)'],
  [['E'], 'Crop and rotate'],
  [['Shift', 'D'], 'Download'],
  [['S'], 'Slideshow'],
  [['Del'], 'Move to the trash'],
  [['Esc'], 'Close'],
  [['?'], 'This overview'],
]

export function ShortcutsDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>
            In the grid: Shift+click chooses a range, Ctrl+A everything, Esc clears.
          </DialogDescription>
        </DialogHeader>
        <dl className="grid max-h-[60dvh] gap-2.5 overflow-y-auto">
          {SHORTCUTS.map(([keys, what]) => (
            <div key={what} className="flex items-center justify-between gap-4">
              <dt>{what}</dt>
              <dd className="flex shrink-0 gap-1">
                {keys.map((key) => (
                  <Kbd key={key}>{key}</Kbd>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  )
}
