'use client'

import { HistoryIcon, RotateCcwIcon } from '@/components/icons'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'

import { listVersionsAction, restoreVersionAction } from '@/apps/cms/admin/actions/documents'
import type { DocumentCollection } from '@/apps/cms/admin/schemas'
import type { VersionSummary } from '@/apps/cms/admin/services/documents'
import { Badge } from '@/components/reui/badge'
import { Button } from '@/components/ui/button'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { LocalTime } from '@/components/local-time'

import { ConfirmDialog } from '../confirm-dialog'

export function VersionsSheet({
  open,
  onOpenChange,
  collection,
  id,
  dirty,
  onRestored,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  collection: DocumentCollection
  id: number
  dirty: boolean
  onRestored: () => void
}) {
  const [versions, setVersions] = useState<VersionSummary[] | null>(null)
  const [confirm, setConfirm] = useState<VersionSummary | null>(null)

  useEffect(() => {
    if (!open) return
    let active = true
    void listVersionsAction(collection, id).then((result) => {
      if (!active) return
      if (result.ok) setVersions(result.data)
      else {
        toast.error(result.error)
        setVersions([])
      }
    })
    return () => {
      active = false
    }
  }, [open, collection, id])

  const restore = async (version: VersionSummary) => {
    const result = await restoreVersionAction(collection, id, version.id)
    if (!result.ok) {
      toast.error(result.error)
      return false
    }
    toast.success('Version restored as a draft')
    setConfirm(null)
    onOpenChange(false)
    onRestored()
  }

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      // Once closed, not while sliding out: show the loading state again on the next opening.
      onOpenChangeComplete={(next) => !next && setVersions(null)}
    >
      <SheetContent className="w-full sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Version history</SheetTitle>
          <SheetDescription>Restoring a version loads it as a new draft. The live version changes only when you publish.</SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-2 overflow-y-auto overscroll-contain px-5 pb-5">
          {versions === null ? (
            Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-14 rounded-xl" />)
          ) : versions.length === 0 ? (
            <Empty className="animate-pop">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <HistoryIcon />
                </EmptyMedia>
                <EmptyTitle>No versions yet</EmptyTitle>
                <EmptyDescription>Each save creates a version you can come back to.</EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            versions.map((version) => (
              <div key={version.id} className="flex animate-item items-center gap-3 rounded-xl bg-card px-3 py-2 ring-1 ring-foreground/8 dark:ring-foreground/10">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{version.title || 'Untitled'}</p>
                  <LocalTime value={version.updatedAt} relative className="block text-xs text-muted-foreground" />
                </div>
                {version.latest && (
                  <Badge variant="info-light" size="sm">
                    Current
                  </Badge>
                )}
                <Badge variant={version.status === 'published' ? 'success-light' : 'secondary'} size="sm">
                  {version.status === 'published' ? 'Published' : 'Draft'}
                </Badge>
                {!version.latest && (
                  <Button size="icon-sm" variant="ghost" onClick={() => setConfirm(version)} aria-label="Restore this version">
                    <RotateCcwIcon />
                  </Button>
                )}
              </div>
            ))
          )}
        </div>
      </SheetContent>
      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(next) => !next && setConfirm(null)}
        title="Restore this version?"
        description={
          dirty
            ? 'Your unsaved edits will be discarded. The restored version becomes the current draft.'
            : 'The restored version becomes the current draft. Publish it to make it live.'
        }
        confirmLabel="Restore"
        onConfirm={() => (confirm ? restore(confirm) : undefined)}
      />
    </Sheet>
  )
}
