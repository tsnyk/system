import { sendFile, type SendOptions, type SendResult } from './send'

export type Status = 'waiting' | 'uploading' | 'created' | 'duplicate' | 'failed' | 'stopped'

export interface Entry {
  key: string
  file: File
  status: Status
  /** 0 while the file is being checked. */
  progress: number
  error?: string
  album?: { id: string; name: string }
  assetId?: string
  isTrashed?: boolean
}

export type Counts = Record<Status, number>

type Send = (file: File, options: SendOptions) => Promise<SendResult>
type AddToAlbum = (
  albumId: string,
  assetIds: string[],
) => Promise<{ ok: true } | { ok: false; error: string }>

const PARALLEL = 3
/** Photos go into their album in groups, not one by one. */
const ALBUM_GROUP = 100
const TELL_EVERY_MS = 100

/**
 * The files being sent. It lives outside the pages, so it goes on while you look around in Immich;
 * closing the tab or leaving for another app's full page load stops it.
 */
export class UploadQueue {
  private entries: readonly Entry[] = []
  private readonly controllers = new Map<string, AbortController>()
  private readonly listeners = new Set<() => void>()
  private readonly forAlbum = new Map<string, string[]>()
  private timer: ReturnType<typeof setTimeout> | null = null
  private running = 0
  private count = 0
  /** Problems with putting photos into an album, which belong to no single file. */
  onAlbumError: (message: string) => void = () => undefined
  /** Everything has been sent, or has failed. */
  onFinished: (counts: Counts) => void = () => undefined

  constructor(
    private readonly send: Send,
    private readonly addToAlbum: AddToAlbum,
  ) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }
  snapshot = () => this.entries

  add(files: File[], album?: Entry['album']) {
    // A new round starts with an empty list, so the counts are about this round.
    if (!this.busy()) this.entries = this.entries.filter(({ status }) => status === 'failed')
    const added = files.map((file): Entry => ({
      key: `${++this.count}`,
      file,
      status: 'waiting',
      progress: 0,
      album,
    }))
    this.entries = [...this.entries, ...added]
    this.tell(true)
    this.pump()
  }

  retry(keys: string[]) {
    const wanted = new Set(keys)
    this.entries = this.entries.map((entry) =>
      wanted.has(entry.key) && (entry.status === 'failed' || entry.status === 'stopped')
        ? { ...entry, status: 'waiting', progress: 0, error: undefined }
        : entry,
    )
    this.tell(true)
    this.pump()
  }

  stop() {
    this.entries = this.entries.map((entry) =>
      entry.status === 'waiting' ? { ...entry, status: 'stopped' } : entry,
    )
    for (const controller of this.controllers.values()) controller.abort()
    this.tell(true)
  }

  clear() {
    if (this.busy()) return
    this.entries = []
    this.tell(true)
  }

  busy = () => this.running > 0 || this.entries.some(({ status }) => status === 'waiting')

  private pump() {
    while (this.running < PARALLEL) {
      const next = this.entries.find(({ status }) => status === 'waiting')
      if (!next) break
      void this.run(next)
    }
  }

  private async run({ key, file, album }: Entry) {
    const controller = new AbortController()
    this.controllers.set(key, controller)
    this.running++
    this.change(key, { status: 'uploading' })
    try {
      const result = await this.send(file, {
        signal: controller.signal,
        onProgress: (progress) => this.change(key, { progress }),
      })
      this.change(key, {
        status: result.status,
        progress: 1,
        assetId: result.id,
        isTrashed: result.isTrashed,
      })
      if (album && !result.isTrashed) {
        const ids = [...(this.forAlbum.get(album.id) ?? []), result.id]
        this.forAlbum.set(album.id, ids)
        if (ids.length >= ALBUM_GROUP) await this.fillAlbums()
      }
    } catch (error) {
      this.change(
        key,
        controller.signal.aborted
          ? { status: 'stopped' }
          : { status: 'failed', error: (error as Error).message },
      )
    }
    this.controllers.delete(key)
    const last = this.running === 1 && !this.entries.some(({ status }) => status === 'waiting')
    if (last) await this.fillAlbums()
    this.running--
    this.tell(true)
    if (this.busy()) this.pump()
    else this.onFinished(countEntries(this.entries))
  }

  private async fillAlbums() {
    const albums = [...this.forAlbum]
    this.forAlbum.clear()
    for (const [id, assetIds] of albums) {
      const result = await this.addToAlbum(id, assetIds).catch(() => ({
        ok: false as const,
        error: 'The photos are in Immich, but could not be added to the album.',
      }))
      if (!result.ok) this.onAlbumError(result.error)
    }
  }

  private change(key: string, change: Partial<Entry>) {
    this.entries = this.entries.map((entry) =>
      entry.key === key ? { ...entry, ...change } : entry,
    )
    this.tell(change.status !== undefined)
  }

  /** Progress comes very often; the page is told about it a few times a second. */
  private tell(now = false) {
    if (now) {
      if (this.timer) clearTimeout(this.timer)
      this.timer = null
      for (const listener of this.listeners) listener()
    } else {
      this.timer ??= setTimeout(() => {
        this.timer = null
        this.tell(true)
      }, TELL_EVERY_MS)
    }
  }
}

export function countEntries(entries: readonly Entry[]): Counts {
  const counts: Counts = {
    waiting: 0,
    uploading: 0,
    created: 0,
    duplicate: 0,
    failed: 0,
    stopped: 0,
  }
  for (const { status } of entries) counts[status]++
  return counts
}

/** How much of a file counts as finished. */
const DONE: Record<Status, number> = {
  waiting: 0,
  uploading: 0,
  created: 1,
  duplicate: 1,
  failed: 1,
  stopped: 1,
}

/** How much of everything has been sent (0 to 1), by size. */
export function uploadedPart(entries: readonly Entry[]): number {
  const total = entries.reduce((sum, { file }) => sum + file.size, 0)
  const sent = entries.reduce(
    (sum, { file, status, progress }) =>
      sum + file.size * (status === 'uploading' ? progress : DONE[status]),
    0,
  )
  return total ? sent / total : 0
}

export const countsText = (counts: Counts) =>
  [
    counts.created && `${counts.created.toLocaleString('en')} added`,
    counts.duplicate && `${counts.duplicate.toLocaleString('en')} already in Immich`,
    counts.failed && `${counts.failed.toLocaleString('en')} failed`,
    counts.stopped && `${counts.stopped.toLocaleString('en')} stopped`,
  ]
    .filter(Boolean)
    .join(' · ')

export const defaultSend: Send = sendFile
