import { useEffect, useRef, useState } from 'react'

import type { ItemImage } from '../types'

import { photoSrc } from '../items-href'

const TIMEOUT_MS = 180_000
const NETWORK_ERROR = 'Not uploaded. Check the connection and try again.'

/** A photo of the form: uploaded (`image`), failed (`error`) or, with neither, on its way. */
export interface Photo {
  key: string
  src: string
  image?: ItemImage
  error?: string
  /** kept to try again after a failure */
  file?: File
}

type Outcome = { image: ItemImage } | { error: string }

async function upload(file: File, signal: AbortSignal): Promise<Outcome> {
  if (file.type && !file.type.startsWith('image/')) return { error: 'This is not a photo.' }
  try {
    const body = new FormData()
    body.set('file', file)
    const response = await fetch('/-/items/images', {
      method: 'POST',
      body,
      signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
    })
    const result: { ok: true; data: ItemImage } | { ok: false; error: string } =
      await response.json()
    return result.ok ? { image: result.data } : { error: result.error || NETWORK_ERROR }
  } catch {
    return { error: NETWORK_ERROR }
  }
}

const fromImage = (image: ItemImage): Photo => ({
  key: image.file,
  src: photoSrc(image.file),
  image,
})

/** The photos of the form, uploaded as soon as they are added, two at a time. */
export function usePhotos(initial: ItemImage[]) {
  const [photos, setPhotos] = useState<Photo[]>(() => initial.map(fromImage))
  const uploads = useRef(new Map<string, { done: Promise<Outcome>; abort: () => void }>())
  const lanes = useRef<Promise<unknown>[]>([Promise.resolve(), Promise.resolve()])
  const previews = useRef(new Set<string>())

  useEffect(() => {
    const running = uploads.current
    const urls = previews.current
    return () => {
      for (const { abort } of running.values()) abort()
      for (const url of urls) URL.revokeObjectURL(url)
    }
  }, [])

  const dropPreview = (url: string) => {
    if (previews.current.delete(url)) URL.revokeObjectURL(url)
  }

  const start = ({ key, src, file }: Photo) => {
    if (!file) return
    const controller = new AbortController()
    const lane = lanes.current.shift()!
    const done = lane.then(() =>
      controller.signal.aborted ? { error: NETWORK_ERROR } : upload(file, controller.signal),
    )
    lanes.current.push(done)
    uploads.current.set(key, { done, abort: () => controller.abort() })
    void done.then((outcome) => {
      if (controller.signal.aborted) return
      setPhotos((all) =>
        all.map((photo) => {
          if (photo.key !== key) return photo
          return 'image' in outcome
            ? { key, image: outcome.image, src: photoSrc(outcome.image.file) }
            : { ...photo, error: outcome.error }
        }),
      )
      if ('image' in outcome) dropPreview(src)
    })
  }

  return {
    photos,
    add(files: Iterable<File>) {
      const added = Array.from(files, (file): Photo => {
        const src = URL.createObjectURL(file)
        previews.current.add(src)
        return { key: src, src, file }
      })
      setPhotos((all) => [...all, ...added])
      added.forEach(start)
    },
    retry(photo: Photo) {
      setPhotos((all) => all.map((p) => (p.key === photo.key ? { ...p, error: undefined } : p)))
      start(photo)
    },
    remove({ key, src }: Photo) {
      uploads.current.get(key)?.abort()
      uploads.current.delete(key)
      dropPreview(src)
      setPhotos((all) => all.filter((photo) => photo.key !== key))
    },
    move(index: number, by: -1 | 1) {
      setPhotos((all) => {
        if (!all[index] || !all[index + by]) return all
        const next = [...all]
        ;[next[index], next[index + by]] = [next[index + by], next[index]]
        return next
      })
    },
    /** Forgets all photos, for the next item. */
    clear() {
      uploads.current.clear()
      setPhotos([])
    },
    /** Waits for running uploads. The files in order, or null when a photo failed. */
    async finished(): Promise<string[] | null> {
      const files = await Promise.all(
        photos.map(async ({ key, image }) => {
          if (image) return image.file
          const outcome = await uploads.current.get(key)?.done
          return outcome && 'image' in outcome ? outcome.image.file : null
        }),
      )
      return files.every((file) => file !== null) ? files : null
    },
  }
}
