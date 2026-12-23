'use client'

import { AlbumDialog } from './dialogs/album-dialog'
import { DateDialog, type DateDefaults } from './dialogs/date-dialog'
import { PlaceDialog } from './dialogs/place-dialog'
import { TagDialog } from './dialogs/tag-dialog'
import { detailsChanged, reloadPhotos } from './events'
import { ShareDialog } from './share-dialog'

export type AssetDialog = 'album' | 'tag' | 'date' | 'place' | 'share'

/** The questions about chosen photos, for the selection bar and the viewer. */
export function AssetDialogs({
  dialog,
  onClose,
  ids,
  date,
  coordinates,
  onDone,
}: {
  dialog: AssetDialog | null
  onClose: () => void
  ids: string[]
  date?: DateDefaults
  coordinates?: string
  onDone?: (dialog: AssetDialog) => void
}) {
  const props = (name: AssetDialog) => ({
    open: dialog === name,
    onOpenChange: (open: boolean) => !open && onClose(),
    ids,
    onDone: () => {
      detailsChanged(ids)
      // Another date moves photos to another month; a place can change their time zone.
      if (name === 'date' || name === 'place') reloadPhotos()
      onDone?.(name)
    },
  })
  return (
    <>
      <AlbumDialog {...props('album')} />
      <TagDialog {...props('tag')} />
      <DateDialog {...props('date')} defaults={date} />
      <PlaceDialog {...props('place')} coordinates={coordinates} />
      <ShareDialog
        open={dialog === 'share'}
        onOpenChange={(open) => !open && onClose()}
        target={{ assetIds: ids }}
      />
    </>
  )
}
