'use client'

import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'

import { CloudUploadIcon } from '@/components/icons'

import { dashboardPath, dataUrl, IMMICH_PATH } from '../href'
import type { Album } from '../types'
import { droppedFiles, isMedia } from '../upload/files'
import { countEntries, countsText } from '../upload/queue'
import { uploads, useUploads } from '../upload/uploads'
import { reloadPhotos } from './events'
import { useImmichPathname, useImmichRouter, useIsFullPage } from './link'
import { getJson } from './use-data'

const UPLOAD_PAGE = `${IMMICH_PATH}/upload`
const TOAST = 'immich-upload'

/** Sends the photos and videos among these files. */
export function addUploads(files: File[], album?: { id: string; name: string }) {
  const media = files.filter(isMedia)
  if (media.length > 0) uploads.add(media, album)
  const skipped = files.length - media.length
  if (files.length > 0 && media.length === 0) toast.error('There are no photos or videos in this.')
  else if (skipped > 0)
    toast.info(`${skipped} ${skipped === 1 ? 'file is' : 'files are'} not a photo or video.`)
}

/** The album whose page this is, or that the upload page is filling. */
export function albumOf(pathname: string, search: string): string | null {
  if (pathname === UPLOAD_PAGE) return new URLSearchParams(search).get('album')
  return new RegExp(`^${IMMICH_PATH}/albums/([0-9a-f-]{36})(/|$)`, 'i').exec(pathname)?.[1] ?? null
}

/**
 * On every Immich page: files can be dropped anywhere (on an album's page they go into the album),
 * and a message tells how the upload is going.
 */
export function UploadDock() {
  const router = useImmichRouter()
  const pathname = useImmichPathname()
  // Its upload button already shows how far it is.
  const quiet = useIsFullPage()
  const [over, setOver] = useState(false)
  const entries = useUploads()
  const counts = countEntries(entries)
  const left = counts.waiting + counts.uploading
  const here = pathname === UPLOAD_PAGE

  useEffect(() => {
    uploads.onAlbumError = (message) => toast.error(message)
    uploads.onFinished = (done) => {
      toast[done.failed ? 'warning' : 'success'](countsText(done) || 'Nothing uploaded', {
        id: TOAST,
        duration: 6000,
        action: { label: 'Show', onClick: () => router.push(UPLOAD_PAGE) },
      })
      reloadPhotos()
      router.refresh()
    }
  }, [router])

  useEffect(() => {
    if (left === 0) return
    if (here || quiet) toast.dismiss(TOAST)
    else
      toast.loading(`Uploading, ${left.toLocaleString('en')} to go`, {
        id: TOAST,
        action: { label: 'Show', onClick: () => router.push(UPLOAD_PAGE) },
      })
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [left, here, quiet, router])

  const depth = useRef(0)
  useEffect(() => {
    // Pictures of the page itself can be dragged too; those are not uploads.
    let own = false
    const wanted = (event: DragEvent) =>
      !own && Boolean(event.dataTransfer?.types.includes('Files')) && !event.defaultPrevented
    const start = () => (own = true)
    const end = () => (own = false)
    const enter = (event: DragEvent) => {
      if (!wanted(event)) return
      depth.current++
      setOver(true)
    }
    const move = (event: DragEvent) => {
      if (wanted(event)) event.preventDefault()
    }
    const leave = (event: DragEvent) => {
      if (!wanted(event)) return
      depth.current = Math.max(0, depth.current - 1)
      if (depth.current === 0) setOver(false)
    }
    const drop = async (event: DragEvent) => {
      const files = wanted(event) && event.dataTransfer ? droppedFiles(event.dataTransfer) : null
      depth.current = 0
      setOver(false)
      if (!files) return
      event.preventDefault()
      const id = albumOf(dashboardPath(location.pathname), location.search)
      const album = id ? await albumName(id) : undefined
      if (album === null) return
      addUploads(await files, album)
    }
    const all = {
      dragstart: start,
      dragend: end,
      dragenter: enter,
      dragover: move,
      dragleave: leave,
      drop,
    }
    for (const [name, listener] of Object.entries(all))
      window.addEventListener(name, listener as EventListener)
    return () => {
      for (const [name, listener] of Object.entries(all))
        window.removeEventListener(name, listener as EventListener)
    }
  }, [])

  if (!over) return null
  return (
    <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-background/70 p-6">
      <div className="flex flex-col items-center gap-3 rounded-3xl border-2 border-dashed border-primary bg-card px-10 py-12 text-center">
        <CloudUploadIcon className="size-10 text-primary" />
        <p className="type-section">Drop to upload</p>
        <p className="text-muted-foreground">
          {pathname.startsWith(`${IMMICH_PATH}/albums/`)
            ? 'Photos, videos or whole folders go into this album.'
            : 'Photos, videos or whole folders.'}
        </p>
      </div>
    </div>
  )
}

/** Null (after a message) when the album cannot be found, so nothing lands in the wrong place. */
async function albumName(id: string): Promise<{ id: string; name: string } | null> {
  try {
    const album = (await getJson<Album[]>(dataUrl('albums'))).find((item) => item.id === id)
    if (!album) throw new Error('This album is no longer there.')
    return { id, name: album.albumName || 'Untitled album' }
  } catch (error) {
    toast.error((error as Error).message)
    return null
  }
}
