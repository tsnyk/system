'use client'

import Link from 'next/link'
import { useRef } from 'react'

import {
  CircleAlertIcon,
  CircleCheckIcon,
  CloudUploadIcon,
  CopyIcon,
  FolderIcon,
  ImagesIcon,
  LayersIcon,
  Loader2Icon,
  RotateCcwIcon,
  XIcon,
} from '@/components/icons'
import { FormLayout, FormSection } from '@/components/shell/page'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { cn } from '@/lib/utils'

import { formatBytes, formatCount } from '../format'
import { albumHref } from '../href'
import { ACCEPT } from '../upload/files'
import { countEntries, countsText, type Entry, type Status } from '../upload/queue'
import { uploads, useUploads } from '../upload/uploads'
import { addUploads } from './upload-dock'

/** So many rows are shown; the rest is only counted. */
const SHOWN = 200
/** What needs a look comes first. */
const ORDER: Record<Status, number> = {
  uploading: 0,
  failed: 1,
  waiting: 2,
  stopped: 3,
  created: 4,
  duplicate: 5,
}

/** Choosing files and folders, and how each of them is doing. Dropping works on the whole page. */
export function Uploader({ album }: { album?: { id: string; name: string } }) {
  const entries = useUploads()
  const files = useRef<HTMLInputElement>(null)
  const folder = useRef<HTMLInputElement>(null)

  const counts = countEntries(entries)
  const left = counts.waiting + counts.uploading
  const busy = left > 0
  const failed = entries.filter(({ status }) => status === 'failed' || status === 'stopped')
  const total = entries.reduce((sum, { file }) => sum + file.size, 0)
  const sent = entries.reduce(
    (sum, entry) =>
      sum + entry.file.size * (entry.status === 'uploading' ? entry.progress : DONE[entry.status]),
    0,
  )
  const shown = [...entries].sort((a, b) => ORDER[a.status] - ORDER[b.status]).slice(0, SHOWN)

  const input = (folders: boolean) => (
    <input
      ref={folders ? folder : files}
      type="file"
      multiple
      accept={folders ? undefined : ACCEPT}
      {...(folders ? { webkitdirectory: '' } : {})}
      className="sr-only"
      tabIndex={-1}
      aria-label={folders ? 'Folder to upload' : 'Photos and videos to upload'}
      onChange={(event) => {
        addUploads([...(event.target.files ?? [])], album)
        event.target.value = ''
      }}
    />
  )

  return (
    <FormLayout>
      <FormSection
        title="Choose photos and videos"
        description="As many and as large as you like. Files Immich already has are not sent again."
      >
        <div className="flex flex-col items-center gap-4 rounded-[14px] border-2 border-dashed border-foreground/15 px-4 py-10 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
            <CloudUploadIcon className="size-6" />
          </span>
          <p className="text-muted-foreground">
            {album ? `They go into “${album.name}”.` : 'Drop files or folders anywhere, or'}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button type="button" onClick={() => files.current?.click()}>
              <ImagesIcon /> Choose files
            </Button>
            <Button type="button" variant="outline" onClick={() => folder.current?.click()}>
              <FolderIcon /> Choose a folder
            </Button>
          </div>
          {input(false)}
          {input(true)}
        </div>
      </FormSection>

      {entries.length > 0 && (
        <FormSection
          title={busy ? `Uploading, ${formatCount(left, 'file')} to go` : 'Done'}
          description={countsText(counts)}
          footer={
            <>
              {busy ? (
                <Button variant="outline" onClick={() => uploads.stop()}>
                  <XIcon /> Stop
                </Button>
              ) : (
                <Button variant="outline" onClick={() => uploads.clear()}>
                  <XIcon /> Clear list
                </Button>
              )}
              {failed.length > 0 && (
                <Button
                  variant="outline"
                  onClick={() => uploads.retry(failed.map(({ key }) => key))}
                >
                  <RotateCcwIcon /> Try again
                </Button>
              )}
              {!busy && (
                <Button
                  nativeButton={false}
                  render={<Link href={album ? albumHref(album.id) : '/-/immich'} />}
                >
                  {album ? <LayersIcon /> : <ImagesIcon />} {album ? 'See the album' : 'See photos'}
                </Button>
              )}
            </>
          }
        >
          {busy && (
            <Progress
              value={total ? Math.round((sent / total) * 100) : 0}
              aria-label="All files together"
            />
          )}
          <ul className="-mx-2 grid gap-1">
            {shown.map((entry) => (
              <EntryRow key={entry.key} entry={entry} />
            ))}
          </ul>
          {entries.length > SHOWN && (
            <p className="type-caption text-muted-foreground">
              And {formatCount(entries.length - SHOWN, 'more file')}.
            </p>
          )}
        </FormSection>
      )}
    </FormLayout>
  )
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

function EntryRow({ entry }: { entry: Entry }) {
  const { file, status, progress } = entry
  return (
    <li className="flex items-center gap-3 rounded-[10px] px-2 py-2">
      <StatusIcon status={status} />
      <div className="grid min-w-0 flex-1 gap-1">
        <div className="flex min-w-0 items-baseline gap-2">
          <span className="truncate font-medium">{file.name}</span>
          <span className="ml-auto shrink-0 type-caption text-muted-foreground">
            {formatBytes(file.size)}
          </span>
        </div>
        {status === 'uploading' &&
          (progress > 0 ? (
            <Progress value={Math.round(progress * 100)} aria-label={`Uploading ${file.name}`} />
          ) : (
            <span className="type-caption text-muted-foreground">Checking…</span>
          ))}
        {status === 'failed' && (
          <span className="type-caption text-destructive">{entry.error}</span>
        )}
        {status === 'duplicate' && (
          <span className="type-caption text-muted-foreground">
            {entry.isTrashed
              ? 'Already in Immich, in the trash. Restore it there.'
              : 'Already in Immich, not sent again.'}
          </span>
        )}
      </div>
    </li>
  )
}

function StatusIcon({ status }: { status: Status }) {
  const label = {
    waiting: 'Waiting',
    uploading: 'Uploading',
    created: 'Added',
    duplicate: 'Already in Immich',
    failed: 'Failed',
    stopped: 'Stopped',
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
      ) : status === 'stopped' ? (
        <XIcon className={cn(className, 'text-muted-foreground')} />
      ) : (
        <Loader2Icon
          className={cn(
            className,
            'text-muted-foreground',
            status === 'uploading' && 'animate-spin motion-reduce:animate-none',
          )}
        />
      )}
    </span>
  )
}
