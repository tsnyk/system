'use client'

import { useRouter } from 'next/navigation'
import { useCallback, useRef, useState } from 'react'
import { toast } from 'sonner'

import { CircleAlertIcon, CircleCheckIcon, XIcon } from '@/components/icons'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { Spinner } from '@/components/ui/spinner'
import { formatBytes } from '@/lib/format'
import { cn } from '@/lib/utils'

import { createFolderAction, createFoldersAction } from '../actions'
import { eachLimited, sendFile, type PickedFolder } from './upload'

/** Requests sent at the same time. Each is one file, so each stays below the request limit. */
const PARALLEL = 3

interface Job {
  id: number
  folder: string
  name: string
  file: File
  sent: number
  status: 'waiting' | 'sending' | 'done' | 'failed'
  error?: string
}

/** The upload queue of a folder page: starts uploads and shows their progress. */
export function useUploads({ maxFileBytes }: { maxFileBytes: number }) {
  const router = useRouter()
  const [jobs, setJobs] = useState<Job[]>([])
  const nextId = useRef(1)
  const controller = useRef<AbortController | null>(null)

  const update = useCallback((id: number, patch: Partial<Job>) => {
    setJobs((current) => current.map((job) => (job.id === id ? { ...job, ...patch } : job)))
  }, [])

  const run = useCallback(
    async (batch: Job[]) => {
      controller.current ??= new AbortController()
      const signal = controller.current.signal
      let failed = 0
      await eachLimited(batch, PARALLEL, async (job) => {
        if (signal.aborted) return
        if (job.file.size > maxFileBytes) {
          failed++
          update(job.id, {
            status: 'failed',
            error: `Larger than ${formatBytes(maxFileBytes)}, the limit for one file.`,
          })
          return
        }
        update(job.id, { status: 'sending' })
        try {
          const result = await sendFile(
            { folder: job.folder, name: job.name, file: job.file },
            (sent) => update(job.id, { sent }),
            signal,
          )
          if (result.ok) update(job.id, { status: 'done', sent: job.file.size })
          else {
            failed++
            update(job.id, { status: 'failed', error: result.error })
          }
        } catch (error) {
          failed++
          update(job.id, { status: 'failed', error: (error as Error).message })
        }
      })
      router.refresh()
      const done = batch.length - failed
      if (failed === 0) toast.success(done === 1 ? 'File uploaded.' : `${done} files uploaded.`)
      else toast.error(`${failed} of ${batch.length} files could not be uploaded.`)
    },
    [maxFileBytes, router, update],
  )

  const enqueue = useCallback((items: { folder: string; name: string; file: File }[]) => {
    const batch = items.map((item): Job => ({
      ...item,
      id: nextId.current++,
      sent: 0,
      status: 'waiting',
    }))
    setJobs((current) => [...current, ...batch])
    return batch
  }, [])

  /**
   * Uploads into `folder`: loose files keep their names (a taken name gets a number), and each
   * picked folder becomes a new folder named after it, with its sub-folders.
   */
  const upload = useCallback(
    async (folder: string, { loose, folders }: { loose: File[]; folders: PickedFolder[] }) => {
      const items = loose.map((file) => ({ folder, name: file.name, file }))
      for (const picked of folders) {
        const created = await createFolderAction(folder, picked.name, true).catch(() => null)
        if (!created?.ok) {
          toast.error(created?.error ?? 'Could not reach the server. Try again.')
          continue
        }
        const base = created.data.path
        if (picked.emptyFolders.length > 0) await createFoldersAction(base, picked.emptyFolders)
        if (picked.files.length === 0) continue
        items.push(
          ...picked.files.map(({ file, relativePath }) => ({
            folder: base,
            name: relativePath,
            file,
          })),
        )
        if (created.data.name !== picked.name) {
          toast.info(
            `“${picked.name}” is already here, so this upload went into “${created.data.name}”.`,
          )
        }
      }
      if (items.length === 0) {
        router.refresh()
        return
      }
      await run(enqueue(items))
    },
    [enqueue, router, run],
  )

  const cancel = useCallback(() => {
    controller.current?.abort()
    controller.current = null
    setJobs((current) =>
      current.map((job) =>
        job.status === 'waiting' || job.status === 'sending'
          ? { ...job, status: 'failed', error: 'Cancelled.' }
          : job,
      ),
    )
  }, [])

  const clear = useCallback(() => {
    setJobs((current) =>
      current.filter((job) => job.status === 'waiting' || job.status === 'sending'),
    )
  }, [])

  return { jobs, upload, cancel, clear }
}

/** Floating glass panel with the queue, bottom right (full width on phones). */
export function UploadPanel({
  jobs,
  onCancel,
  onClear,
}: {
  jobs: Job[]
  onCancel: () => void
  onClear: () => void
}) {
  if (jobs.length === 0) return null
  const active = jobs.filter((job) => job.status === 'waiting' || job.status === 'sending')
  const failed = jobs.filter((job) => job.status === 'failed')
  const total = jobs.reduce((sum, job) => sum + job.file.size, 0)
  const sent = jobs.reduce(
    (sum, job) => sum + (job.status === 'failed' ? job.file.size : job.sent),
    0,
  )
  const percent = total === 0 ? 100 : Math.min(100, Math.round((sent / total) * 100))
  // Failures first, then what is moving, then the rest; long queues show only the top.
  const shown = [...jobs].sort((a, b) => rank(a) - rank(b)).slice(0, 50)

  return (
    <section
      aria-label="Uploads"
      className="glass-strong animate-page fixed right-[calc(0.75rem+var(--safe-right))] bottom-[max(0.75rem,var(--safe-bottom))] left-[calc(0.75rem+var(--safe-left))] z-40 grid max-h-[60dvh] gap-3 rounded-3xl p-4 sm:right-[calc(1.5rem+var(--safe-right))] sm:bottom-[max(1.5rem,var(--safe-bottom))] sm:left-auto sm:w-[24rem]"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="grid min-w-0 gap-0.5">
          <h2 className="type-card-title">
            {active.length > 0
              ? `Uploading ${active.length} ${active.length === 1 ? 'file' : 'files'}`
              : failed.length > 0
                ? `${failed.length} ${failed.length === 1 ? 'upload' : 'uploads'} failed`
                : 'Uploads finished'}
          </h2>
          <p className="type-caption text-muted-foreground" aria-live="polite">
            {formatBytes(Math.min(sent, total))} of {formatBytes(total)}
          </p>
        </div>
        {active.length > 0 ? (
          <Button variant="outline" size="sm" onClick={onCancel}>
            Cancel
          </Button>
        ) : (
          <Button variant="ghost" size="icon-sm" aria-label="Close uploads" onClick={onClear}>
            <XIcon />
          </Button>
        )}
      </div>
      <Progress value={percent} aria-label="Upload progress" />
      <ul className="-mx-1 grid gap-1 overflow-y-auto px-1">
        {shown.map((job) => (
          <li
            key={job.id}
            className="flex min-w-0 items-center gap-2 rounded-[10px] bg-card/70 px-3 py-2"
          >
            <span className="shrink-0" aria-hidden="true">
              {job.status === 'done' ? (
                <CircleCheckIcon className="size-4 text-primary" />
              ) : job.status === 'failed' ? (
                <CircleAlertIcon className="size-4 text-destructive" />
              ) : job.status === 'sending' ? (
                <Spinner className="size-4" />
              ) : (
                <span className="block size-4 rounded-full border border-dashed border-foreground/30" />
              )}
            </span>
            <span className="grid min-w-0 flex-1">
              <span className="truncate" title={job.name}>
                {job.name}
              </span>
              <span
                className={cn(
                  'type-caption truncate',
                  job.status === 'failed' ? 'text-destructive' : 'text-muted-foreground',
                )}
              >
                {job.status === 'failed'
                  ? job.error
                  : job.status === 'sending'
                    ? `${formatBytes(job.sent)} of ${formatBytes(job.file.size)}`
                    : formatBytes(job.file.size)}
              </span>
            </span>
          </li>
        ))}
        {jobs.length > shown.length && (
          <li className="type-caption px-3 py-1 text-muted-foreground">
            and {jobs.length - shown.length} more
          </li>
        )}
      </ul>
    </section>
  )
}

const rank = (job: Job) => ({ failed: 0, sending: 1, waiting: 2, done: 3 })[job.status]
