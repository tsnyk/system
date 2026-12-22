'use client'

import Link from 'next/link'
import { useCallback, useRef, useState } from 'react'

import {
  CircleAlertIcon,
  CircleCheckIcon,
  CloudUploadIcon,
  CopyIcon,
  ImagesIcon,
  Loader2Icon,
  XIcon,
} from '@/components/icons'
import { FormLayout, FormSection } from '@/components/shell/page'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { cn } from '@/lib/utils'

import { formatBytes, formatCount } from '../format'
import { MAX_UPLOAD_BYTES, uploadUrl } from '../href'
import type { UploadResult } from '../types'

type Status = 'waiting' | 'uploading' | 'created' | 'duplicate' | 'failed'

interface Entry {
  key: string
  file: File
  status: Status
  progress: number
  error?: string
}

const PARALLEL = 3
const ACCEPT =
  'image/*,video/*,.heic,.heif,.dng,.cr2,.cr3,.nef,.arw,.raf,.orf,.rw2,.mkv,.mts,.insp,.insv'

/** Sends one file, and reports how far it is. */
function send(file: File, onProgress: (fraction: number) => void): Promise<UploadResult> {
  return new Promise((resolve, reject) => {
    const form = new FormData()
    form.set('file', file, file.name)
    form.set('lastModified', String(file.lastModified))
    const xhr = new XMLHttpRequest()
    xhr.open('POST', uploadUrl())
    xhr.responseType = 'json'
    xhr.upload.onprogress = (event) =>
      event.lengthComputable && onProgress(event.loaded / event.total)
    xhr.onload = () => {
      const body = xhr.response as { error?: { message?: string } } | UploadResult | null
      if (xhr.status >= 200 && xhr.status < 300 && body && 'status' in body) resolve(body)
      else if (xhr.status === 413)
        reject(new Error('Too large for the system or the proxy in front of it.'))
      else
        reject(
          new Error(
            (body as { error?: { message?: string } })?.error?.message ??
              `Upload failed (${xhr.status}).`,
          ),
        )
    }
    xhr.onerror = () => reject(new Error('The connection was lost.'))
    xhr.send(form)
  })
}

export function Uploader() {
  const [entries, setEntries] = useState<Entry[]>([])
  const [dragging, setDragging] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const running = useRef(0)
  const queue = useRef<Entry[]>([])

  const update = useCallback((key: string, change: Partial<Entry>) => {
    setEntries((list) => list.map((entry) => (entry.key === key ? { ...entry, ...change } : entry)))
  }, [])

  const pump = useCallback(
    function pump() {
      while (running.current < PARALLEL && queue.current.length > 0) {
        const entry = queue.current.shift()!
        running.current++
        update(entry.key, { status: 'uploading', progress: 0 })
        send(entry.file, (progress) => update(entry.key, { progress }))
          .then((result) => update(entry.key, { status: result.status, progress: 1 }))
          .catch((error: Error) => update(entry.key, { status: 'failed', error: error.message }))
          .finally(() => {
            running.current--
            pump()
          })
      }
    },
    [update],
  )

  const add = useCallback(
    (files: FileList | File[]) => {
      const added: Entry[] = [...files].map((file, i) => ({
        key: `${Date.now()}-${i}-${file.name}`,
        file,
        status: file.size > MAX_UPLOAD_BYTES ? 'failed' : 'waiting',
        progress: 0,
        error:
          file.size > MAX_UPLOAD_BYTES
            ? `Larger than ${formatBytes(MAX_UPLOAD_BYTES)}.`
            : undefined,
      }))
      setEntries((list) => [...added, ...list])
      queue.current.push(...added.filter((entry) => entry.status === 'waiting'))
      pump()
    },
    [pump],
  )

  const counts = entries.reduce(
    (sum, entry) => ({ ...sum, [entry.status]: sum[entry.status] + 1 }),
    { waiting: 0, uploading: 0, created: 0, duplicate: 0, failed: 0 } as Record<Status, number>,
  )
  const busy = counts.waiting + counts.uploading > 0
  const finished = entries.length > 0 && !busy

  return (
    <FormLayout>
      <FormSection
        title="Choose photos and videos"
        description={`Pick as many as you like; each file can be up to ${formatBytes(MAX_UPLOAD_BYTES)}.`}
      >
        <div
          onDragOver={(event) => {
            event.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault()
            setDragging(false)
            if (event.dataTransfer.files.length) add(event.dataTransfer.files)
          }}
          className={cn(
            'flex flex-col items-center gap-3 rounded-[14px] border-2 border-dashed border-foreground/15 px-4 py-10 text-center transition-colors duration-150',
            dragging && 'border-primary bg-primary/5',
          )}
        >
          <span className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
            <CloudUploadIcon className="size-6" />
          </span>
          <p className="text-muted-foreground">Drop files here, or</p>
          <Button type="button" onClick={() => input.current?.click()}>
            <ImagesIcon /> Choose files
          </Button>
          <input
            ref={input}
            type="file"
            multiple
            accept={ACCEPT}
            className="sr-only"
            tabIndex={-1}
            aria-label="Photos and videos to upload"
            onChange={(event) => {
              if (event.target.files?.length) add(event.target.files)
              event.target.value = ''
            }}
          />
        </div>
      </FormSection>

      {entries.length > 0 && (
        <FormSection
          title={
            busy ? `Uploading ${formatCount(counts.waiting + counts.uploading, 'file')}…` : 'Done'
          }
          description={[
            counts.created && `${counts.created} added`,
            counts.duplicate && `${counts.duplicate} already in Immich`,
            counts.failed && `${counts.failed} failed`,
          ]
            .filter(Boolean)
            .join(' · ')}
          footer={
            finished ? (
              <>
                <Button variant="outline" onClick={() => setEntries([])}>
                  <XIcon /> Clear list
                </Button>
                <Button nativeButton={false} render={<Link href="/-/immich" />}>
                  <ImagesIcon /> See photos
                </Button>
              </>
            ) : undefined
          }
        >
          <ul className="-mx-2 grid gap-1" aria-live="polite">
            {entries.map((entry) => (
              <li key={entry.key} className="flex items-center gap-3 rounded-[10px] px-2 py-2">
                <StatusIcon status={entry.status} />
                <div className="grid min-w-0 flex-1 gap-1">
                  <div className="flex min-w-0 items-baseline gap-2">
                    <span className="truncate font-medium">{entry.file.name}</span>
                    <span className="ml-auto shrink-0 type-caption text-muted-foreground">
                      {formatBytes(entry.file.size)}
                    </span>
                  </div>
                  {entry.status === 'uploading' && (
                    <Progress
                      value={Math.round(entry.progress * 100)}
                      aria-label={`Uploading ${entry.file.name}`}
                    />
                  )}
                  {entry.status === 'failed' && (
                    <span className="type-caption text-destructive">{entry.error}</span>
                  )}
                  {entry.status === 'duplicate' && (
                    <span className="type-caption text-muted-foreground">
                      Already in Immich, skipped.
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </FormSection>
      )}
    </FormLayout>
  )
}

function StatusIcon({ status }: { status: Status }) {
  const label = {
    waiting: 'Waiting',
    uploading: 'Uploading',
    created: 'Added',
    duplicate: 'Already in Immich',
    failed: 'Failed',
  }[status]
  const className = 'size-5 shrink-0'
  return (
    <span title={label} className="flex">
      <span className="sr-only">{label}</span>
      {status === 'created' ? (
        <CircleCheckIcon className={cn(className, 'text-primary')} />
      ) : status === 'duplicate' ? (
        <CopyIcon className={cn(className, 'text-muted-foreground')} />
      ) : status === 'failed' ? (
        <CircleAlertIcon className={cn(className, 'text-destructive')} />
      ) : (
        <Loader2Icon
          className={cn(
            className,
            'text-muted-foreground',
            status === 'uploading' && 'animate-spin',
          )}
        />
      )}
    </span>
  )
}
