'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'

import { CloudUploadIcon, SearchIcon } from '@/components/icons'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { Spinner } from '@/components/ui/spinner'
import { cn } from '@/lib/utils'

import { findSlipsAction } from '../actions'
import { plural } from '../format'
import { MAX_SLIPS } from '../schema'
import { sendSlips, type SendState } from '../slips/send'
import { attempt } from './attempt'

const REFRESH_MS = 4000

/** Chooses slips, or looks for them in Immich, and shows how far reading is. */
export function SlipUpload({
  waiting,
  problem,
  withImmich,
}: {
  waiting: number
  problem: string | null
  withImmich: boolean
}) {
  const router = useRouter()
  const [dragging, setDragging] = useState(false)
  const [sending, setSending] = useState<SendState | null>(null)
  const [failed, setFailed] = useState<SendState['failed']>([])
  const [searching, setSearching] = useState(false)
  const leaving = useRef<AbortController | null>(null)
  useEffect(() => () => leaving.current?.abort(), [])

  const busy = sending !== null
  useEffect(() => {
    if (!busy) return
    const ask = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [busy])

  useEffect(() => {
    if (waiting === 0) return
    const timer = setInterval(() => !document.hidden && router.refresh(), REFRESH_MS)
    return () => clearInterval(timer)
  }, [waiting, router])

  const send = async (chosen: File[]) => {
    if (sending || chosen.length === 0) return
    const files = chosen.slice(0, MAX_SLIPS)
    if (chosen.length > MAX_SLIPS) {
      toast.warning(`Only the first ${MAX_SLIPS.toLocaleString('en')} pictures are used.`)
    }
    const controller = new AbortController()
    leaving.current = controller
    setFailed([])
    setSending({ total: files.length, done: 0, known: 0, failed: [] })
    const result = await sendSlips(files, setSending, controller.signal)
    if (controller.signal.aborted) return
    setSending(null)
    setFailed(result.failed)
    const added = result.done - result.known - result.failed.length
    if (added > 0) toast.success(`${plural(added, 'slip')} uploaded.`)
    if (result.known > 0)
      toast.info(`${plural(result.known, 'picture was', 'pictures were')} already here.`)
    router.refresh()
  }

  const search = async () => {
    setSearching(true)
    const result = await attempt(findSlipsAction())
    setSearching(false)
    if (!result.ok) return void toast.error(result.error)
    const { queued } = result.data
    if (queued > 0) toast.success(`${plural(queued, 'photo')} to check.`)
    else toast.info('No new photos that look like slips.')
  }

  return (
    <div className="grid gap-4">
      <label
        className={cn(
          'flex min-h-44 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-foreground/20 bg-card/60 p-6 text-center text-sm transition-colors duration-150 hover:bg-accent/60 has-focus-visible:border-ring has-focus-visible:ring-3 has-focus-visible:ring-ring/50',
          dragging && 'border-primary bg-brand-soft',
          sending && 'pointer-events-none opacity-60',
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
          void send([...event.dataTransfer.files])
        }}
      >
        <span className="flex size-12 items-center justify-center rounded-[14px] bg-brand-soft text-brand-soft-foreground">
          <CloudUploadIcon className="size-6" />
        </span>
        <span className="font-medium">Choose bank or TrueMoney slips</span>
        <span className="text-muted-foreground">
          Pictures, up to {MAX_SLIPS.toLocaleString('en')} at once
        </span>
        <input
          type="file"
          multiple
          accept="image/*"
          aria-label="Slips"
          className="sr-only"
          disabled={sending !== null}
          onChange={(event) => {
            const files = [...(event.target.files ?? [])]
            event.target.value = ''
            void send(files)
          }}
        />
      </label>
      {withImmich && (
        <Button variant="outline" disabled={searching} onClick={() => void search()}>
          {searching ? <Spinner /> : <SearchIcon />} Find slips in Immich
        </Button>
      )}

      {sending && (
        <div className="grid gap-2 text-sm" role="status">
          <span>
            Uploading {sending.done.toLocaleString('en')} of {sending.total.toLocaleString('en')}.
            Keep this page open.
          </span>
          <Progress value={(sending.done / sending.total) * 100} aria-label="Upload" />
        </div>
      )}
      {waiting > 0 && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
          {problem ? (
            <span className="text-destructive">{problem}</span>
          ) : (
            <>
              <Spinner /> Reading: {plural(waiting, 'picture')} left. You can close this page.
            </>
          )}
        </p>
      )}
      {failed.length > 0 && (
        <details className="rounded-2xl bg-card p-4 text-sm ring-1 ring-foreground/8 dark:ring-foreground/10">
          <summary className="cursor-pointer font-medium">
            {plural(failed.length, 'file')} not uploaded
          </summary>
          <ul className="mt-2 grid max-h-64 gap-1 overflow-y-auto text-muted-foreground">
            {failed.map(({ name, error }, i) => (
              <li key={i} className="wrap-anywhere">
                {name}: {error}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}
