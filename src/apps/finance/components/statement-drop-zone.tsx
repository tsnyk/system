'use client'

import { useState } from 'react'

import { CloudUploadIcon, PlusIcon } from '@/components/icons'
import { cn } from '@/lib/utils'

const ACCEPT = '.pdf,.csv,.xlsx,application/pdf,text/csv'

/** Files are chosen or dropped here. `compact`: a single line below the files already listed. */
export function StatementDropZone({
  compact = false,
  onFiles,
}: {
  compact?: boolean
  onFiles: (files: File[]) => void
}) {
  const [dragging, setDragging] = useState(false)
  return (
    <label
      className={cn(
        'flex cursor-pointer items-center justify-center rounded-2xl border border-dashed border-foreground/20 bg-card/60 text-center text-sm transition-colors duration-150 hover:bg-accent/60 has-focus-visible:border-ring has-focus-visible:ring-3 has-focus-visible:ring-ring/50',
        compact ? 'min-h-12 gap-2 px-4 py-2' : 'min-h-44 flex-col gap-2 p-6',
        dragging && 'border-primary bg-brand-soft',
      )}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return
        event.preventDefault()
        setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault()
        setDragging(false)
        onFiles([...event.dataTransfer.files])
      }}
    >
      {compact ? (
        <>
          <PlusIcon className="size-4" />
          <span className="font-medium">Add more files</span>
        </>
      ) : (
        <>
          <span className="flex size-12 items-center justify-center rounded-[14px] bg-brand-soft text-brand-soft-foreground">
            <CloudUploadIcon className="size-6" />
          </span>
          <span className="font-medium">Choose bank statements</span>
          <span className="text-muted-foreground">PDF, CSV or XLSX, one or several</span>
        </>
      )}
      <input
        type="file"
        multiple
        accept={ACCEPT}
        aria-label={compact ? 'Add more bank statements' : 'Bank statements'}
        className="sr-only"
        onChange={(event) => {
          // Copied first: emptying the field also empties its list.
          const files = [...(event.target.files ?? [])]
          event.target.value = '' // the same file can be chosen again
          onFiles(files)
        }}
      />
    </label>
  )
}
