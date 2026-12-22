'use client'

import {
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CircleAlertIcon,
  CopyIcon,
  ImageIcon,
  ImageUpIcon,
  Trash2Icon,
  XIcon,
} from '@/components/icons'
import { useRouter } from 'next/navigation'
import { useEffect, useId, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { toast } from 'sonner'

import { AnimatePresence, motion } from 'motion/react'

import { deleteMediaAction, updateMediaAction } from '@/apps/cms/admin/actions/media'
import { mediaFormSchema, type MediaFormValues } from '@/apps/cms/admin/schemas'
import type { MediaSummary } from '@/apps/cms/admin/services/media'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { EmptyState, Filters } from '@/components/shell/page'
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Progress, ProgressTrack } from '@/components/animate-ui/components/base/progress'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { Spinner } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'
import { useListParams } from '@/hooks/use-list-params'
import { formatBytes } from '@/lib/format'
import { uploadMediaWithProgress } from '@/apps/cms/lib/upload-with-progress'
import { cn } from '@/lib/utils'
import { LocalTime } from '@/components/local-time'

import { ConfirmDialog } from './confirm-dialog'
import { SearchInput } from './search-input'

const ACCEPT = 'image/jpeg,image/png,image/webp,image/avif,image/gif'

const TYPE_ITEMS = [
  { value: 'all', label: 'All types' },
  { value: 'image/jpeg', label: 'JPEG' },
  { value: 'image/png', label: 'PNG' },
  { value: 'image/webp', label: 'WebP' },
  { value: 'image/avif', label: 'AVIF' },
  { value: 'image/gif', label: 'GIF' },
]

const SORT_ITEMS = [
  { value: '-createdAt', label: 'Newest first' },
  { value: 'createdAt', label: 'Oldest first' },
  { value: 'filename', label: 'Name' },
  { value: '-filesize', label: 'Largest first' },
]

function altFromFilename(name: string): string {
  return name
    .replace(/\.[^.]+$/, '')
    .replace(/[-_]+/g, ' ')
    .trim()
}

interface QueueItem {
  key: string
  file: File
  state: 'queued' | 'uploading' | 'done' | 'error'
  /** Bytes sent, 0–100. */
  progress: number
  error?: string
}

export interface MediaLibraryProps {
  rows: MediaSummary[]
  total: number
  page: number
  totalPages: number
  q: string
  type: string
  sort: string
  openUpload?: boolean
  maxUploadMb: number
}

export function MediaLibrary({
  rows,
  total,
  page,
  totalPages,
  q,
  type,
  sort,
  openUpload = false,
  maxUploadMb,
}: MediaLibraryProps) {
  const router = useRouter()
  const { setParams, isPending } = useListParams()
  const inputId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [queue, setQueue] = useState<QueueItem[]>([])
  const [dragging, setDragging] = useState(false)
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [editing, setEditing] = useState<MediaSummary | null>(null)
  const [pendingDelete, setPendingDelete] = useState<number[] | null>(null)
  const uploadingRef = useRef(false)
  const pendingRef = useRef<QueueItem[]>([])

  // New rows (paging, filters, uploads) start with a clean selection.
  const [selectionRows, setSelectionRows] = useState(rows)
  if (selectionRows !== rows) {
    setSelectionRows(rows)
    setSelected(new Set())
  }

  // The sidebar's "Upload media" link lands here with ?upload=1. Browsers only open a
  // file chooser from a click, so show a dropzone instead of opening it directly.
  const [showDropzone, setShowDropzone] = useState(openUpload)

  const patchItem = (key: string, patch: Partial<QueueItem>) =>
    setQueue((current) => current.map((i) => (i.key === key ? { ...i, ...patch } : i)))

  /** Upload files one at a time, so each gets its own result; files added meanwhile join the same run. */
  const drainQueue = async () => {
    if (uploadingRef.current) return
    uploadingRef.current = true
    try {
      for (let next = pendingRef.current.shift(); next; next = pendingRef.current.shift()) {
        const key = next.key
        patchItem(key, { state: 'uploading', progress: 0 })
        const data = new FormData()
        data.set('file', next.file)
        data.set('alt', altFromFilename(next.file.name) || next.file.name)
        try {
          const result = await uploadMediaWithProgress(data, (progress) =>
            patchItem(key, { progress }),
          )
          patchItem(
            key,
            result.ok ? { state: 'done', progress: 100 } : { state: 'error', error: result.error },
          )
        } catch {
          patchItem(key, { state: 'error', error: 'Upload failed' })
        }
      }
    } finally {
      uploadingRef.current = false
      router.refresh()
    }
  }

  const addFiles = (files: FileList | File[]) => {
    const items: QueueItem[] = Array.from(files).map((file) => {
      const tooBig = file.size > maxUploadMb * 1024 * 1024
      const badType = !ACCEPT.split(',').includes(file.type)
      return {
        key: `${file.name}-${file.size}-${file.lastModified}-${Math.random()}`,
        file,
        progress: 0,
        state: tooBig || badType ? 'error' : 'queued',
        error: badType
          ? 'Unsupported file type'
          : tooBig
            ? `Larger than ${maxUploadMb} MB`
            : undefined,
      }
    })
    setQueue((current) => [...current.filter((i) => i.state !== 'done'), ...items])
    pendingRef.current.push(...items.filter((i) => i.state === 'queued'))
    void drainQueue()
  }

  const doneCount = queue.filter((i) => i.state === 'done').length
  const activeCount = queue.filter((i) => i.state === 'queued' || i.state === 'uploading').length
  // Overall progress counts finished files (done or failed) as 100% and the active one by bytes sent.
  const overallProgress = queue.length
    ? queue.reduce(
        (sum, i) => sum + (i.state === 'done' || i.state === 'error' ? 100 : i.progress),
        0,
      ) / queue.length
    : 0

  return (
    <div
      className="flex flex-col gap-4"
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return
        event.preventDefault()
        setDragging(true)
      }}
      onDragLeave={(event) => {
        if (event.currentTarget.contains(event.relatedTarget as Node)) return
        setDragging(false)
      }}
      onDrop={(event) => {
        event.preventDefault()
        setDragging(false)
        if (event.dataTransfer.files.length) addFiles(event.dataTransfer.files)
      }}
    >
      <input
        ref={inputRef}
        id={inputId}
        type="file"
        multiple
        accept={ACCEPT}
        className="sr-only"
        onChange={(event) => {
          if (event.target.files?.length) addFiles(event.target.files)
          event.target.value = ''
        }}
      />

      {/* Toolbar */}
      <div className="flex min-h-10 min-w-0 flex-wrap items-center gap-2">
        {selected.size > 0 ? (
          <div
            key="selection"
            className="glass-strong flex w-full animate-pop flex-wrap items-center gap-2 rounded-3xl py-1.5 pr-1.5 pl-4 sm:rounded-full"
          >
            <span className="text-sm font-medium">
              <span key={selected.size} className="inline-block animate-pop tabular-nums">
                {selected.size}
              </span>{' '}
              selected
            </span>
            <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>
              <XIcon /> Clear
            </Button>
            <Button variant="destructive" size="sm" className="ml-auto" onClick={() => setPendingDelete([...selected])}>
              <Trash2Icon /> Delete
            </Button>
          </div>
        ) : (
          <div key="filters" className="flex w-full min-w-0 animate-pop flex-wrap items-center gap-2">
            <Filters
              className="min-w-0 flex-1"
              search={<SearchInput placeholder="Search media" className="sm:w-full" />}
              activeCount={type ? 1 : 0}
            >
              <Select
                items={TYPE_ITEMS}
                value={type || 'all'}
                onValueChange={(value) => setParams({ type: value as string })}
              >
                <SelectTrigger className="w-full md:w-36" aria-label="File type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TYPE_ITEMS.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select
                items={SORT_ITEMS}
                value={sort}
                onValueChange={(value) => setParams({ sort: value as string })}
              >
                <SelectTrigger className="w-full md:w-40" aria-label="Sort">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SORT_ITEMS.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Filters>
            <div className="ml-auto flex items-center gap-2">
              {isPending && <Spinner className="text-muted-foreground" />}
              <Button onClick={() => inputRef.current?.click()}>
                <ImageUpIcon /> Upload
              </Button>
            </div>
          </div>
        )}
      </div>

      <AnimatePresence initial={false}>
        {showDropzone && queue.length === 0 && (
          <motion.label
            key="dropzone"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ type: 'spring', stiffness: 300, damping: 30 }}
            htmlFor={inputId}
            className={cn(
              'relative flex min-h-40 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-foreground/15 bg-card/60 p-6 text-center transition-colors duration-150 hover:bg-accent/60',
              dragging && 'border-primary bg-brand-soft',
            )}
          >
            <motion.div
              className="flex size-10 items-center justify-center rounded-full bg-muted"
              animate={dragging ? { y: -4, scale: 1.1 } : { y: 0, scale: 1 }}
              transition={{ type: 'spring', stiffness: 400, damping: 20 }}
            >
              <ImageUpIcon className="size-5 text-muted-foreground" />
            </motion.div>
            <p className="font-medium">Drop images here or click to browse</p>
            <p className="text-xs text-muted-foreground">
              JPEG, PNG, WebP, AVIF or GIF, up to {maxUploadMb} MB each
            </p>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="absolute top-2 right-2"
              aria-label="Hide upload area"
              onClick={(event) => {
                event.preventDefault()
                setShowDropzone(false)
              }}
            >
              <XIcon />
            </Button>
          </motion.label>
        )}
      </AnimatePresence>

      {/* Upload queue */}
      <AnimatePresence initial={false}>
        {queue.length > 0 && (
          <motion.div
            key="upload-queue"
            layout
            initial={{ opacity: 0, y: -8, height: 0 }}
            animate={{ opacity: 1, y: 0, height: 'auto' }}
            exit={{ opacity: 0, y: -8, height: 0 }}
            transition={{ type: 'spring', stiffness: 300, damping: 30 }}
            className="overflow-hidden rounded-2xl bg-card ring-1 ring-foreground/8 dark:ring-foreground/10"
          >
            <div className="p-4">
              <div className="mb-3 flex flex-wrap items-center gap-3">
                <p className="text-sm font-medium">
                  {activeCount > 0
                    ? `Uploading ${doneCount + 1} of ${doneCount + activeCount}…`
                    : `Uploaded ${doneCount} of ${queue.length}`}
                </p>
                <Progress value={overallProgress} className="max-w-48 flex-1">
                  <ProgressTrack className="h-1.5" />
                </Progress>
                <span className="w-9 text-right text-xs text-muted-foreground tabular-nums">
                  {Math.round(overallProgress)}%
                </span>
                {activeCount === 0 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="ml-auto animate-pop"
                    onClick={() => setQueue([])}
                  >
                    Dismiss
                  </Button>
                )}
              </div>
              <ul className="flex flex-col gap-2">
                <AnimatePresence initial={false}>
                  {queue.map((item) => (
                    <motion.li
                      key={item.key}
                      layout
                      initial={{ opacity: 0, x: -12 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 12 }}
                      transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                      className="flex flex-col gap-1 text-sm"
                    >
                      <div className="flex items-center gap-2">
                        <AnimatePresence mode="wait" initial={false}>
                          <motion.span
                            key={item.state}
                            initial={{ scale: 0.4, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0.4, opacity: 0 }}
                            transition={{ type: 'spring', stiffness: 500, damping: 25 }}
                            className="flex size-4 items-center justify-center"
                          >
                            {item.state === 'uploading' ? (
                              <Spinner className="size-4" />
                            ) : item.state === 'done' ? (
                              <CheckIcon className="size-4 text-success" />
                            ) : item.state === 'error' ? (
                              <CircleAlertIcon className="size-4 text-destructive" />
                            ) : null}
                          </motion.span>
                        </AnimatePresence>
                        <span className="min-w-0 flex-1 truncate">{item.file.name}</span>
                        <span
                          className={cn(
                            'text-xs text-muted-foreground tabular-nums',
                            item.state === 'error' && 'text-destructive',
                          )}
                        >
                          {item.error ??
                            (item.state === 'uploading'
                              ? item.progress < 100
                                ? `${item.progress}% of ${formatBytes(item.file.size)}`
                                : 'Processing…'
                              : formatBytes(item.file.size))}
                        </span>
                      </div>
                      <AnimatePresence initial={false}>
                        {item.state === 'uploading' && (
                          <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0 }}
                            className="pl-6"
                          >
                            <Progress value={item.progress}>
                              <ProgressTrack className="h-1" />
                            </Progress>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </motion.li>
                  ))}
                </AnimatePresence>
              </ul>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Grid */}
      {rows.length === 0 ? (
        <EmptyState
          className={cn('transition-colors', dragging && 'border-primary bg-brand-soft')}
          icon={<ImageIcon />}
          title={q || type ? 'No matching images' : 'No images yet'}
          description={q || type ? 'Try a different search or filter.' : 'Drop images anywhere on this page or use Upload.'}
          action={
            !q && !type ? (
              <Button variant="outline" onClick={() => inputRef.current?.click()}>
                <ImageUpIcon /> Upload images
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div
          className={cn(
            'grid grid-cols-[repeat(auto-fill,minmax(min(100%,9.5rem),1fr))] gap-4 rounded-2xl transition duration-200',
            dragging && 'outline-2 outline-offset-4 outline-primary outline-dashed',
            isPending && 'opacity-60',
          )}
        >
          {rows.map((media, index) => {
            const isSelected = selected.has(media.id)
            return (
              <motion.div
                key={media.id}
                layout
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  type: 'spring',
                  stiffness: 300,
                  damping: 28,
                  delay: Math.min(index, 12) * 0.02,
                }}
                className={cn(
                  'group relative overflow-hidden rounded-2xl bg-card ring-1 ring-foreground/8 transition-colors duration-150 hover:bg-accent/60 dark:ring-foreground/10',
                  isSelected && 'ring-2 ring-primary',
                )}
              >
                <button
                  type="button"
                  className="block w-full rounded-2xl text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
                  onClick={() => setEditing(media)}
                >
                  <div className="aspect-4/3 overflow-hidden bg-muted">
                    {media.thumbnailUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element -- same-origin Payload file route
                      <img
                        src={media.thumbnailUrl}
                        alt={media.alt}
                        loading="lazy"
                        className="size-full object-cover"
                      />
                    ) : (
                      <div className="flex size-full items-center justify-center">
                        <ImageIcon className="text-muted-foreground" />
                      </div>
                    )}
                  </div>
                  <div className="grid gap-0.5 p-3">
                    <span className="truncate text-sm font-medium">
                      {media.alt || media.filename}
                    </span>
                    <span className="truncate text-xs text-muted-foreground">
                      {media.width && media.height ? `${media.width}×${media.height} · ` : ''}
                      {formatBytes(media.filesize)}
                    </span>
                  </div>
                </button>
                <div
                  className={cn(
                    'glass absolute top-2 left-2 flex rounded-lg p-1.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 pointer-coarse:opacity-100',
                    (isSelected || selected.size > 0) && 'opacity-100',
                  )}
                >
                  <Checkbox
                    checked={isSelected}
                    aria-label={`Select ${media.alt || media.filename}`}
                    onCheckedChange={(checked) =>
                      setSelected((current) => {
                        const next = new Set(current)
                        if (checked) next.add(media.id)
                        else next.delete(media.id)
                        return next
                      })
                    }
                  />
                </div>
              </motion.div>
            )
          })}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
          <span>
            Page {page} of {totalPages} · {total.toLocaleString()} images
          </span>
          <div className="flex gap-1">
            <Button
              variant="outline"
              size="icon"
              disabled={page <= 1}
              onClick={() => setParams({ page: page - 1 })}
            >
              <ChevronLeftIcon />
              <span className="sr-only">Previous page</span>
            </Button>
            <Button
              variant="outline"
              size="icon"
              disabled={page >= totalPages}
              onClick={() => setParams({ page: page + 1 })}
            >
              <ChevronRightIcon />
              <span className="sr-only">Next page</span>
            </Button>
          </div>
        </div>
      )}

      <MediaSheet
        media={editing}
        onOpenChange={(open) => !open && setEditing(null)}
        onSaved={(updated) => {
          setEditing(updated)
          router.refresh()
        }}
        onDelete={(id) => setPendingDelete([id])}
      />
      <ConfirmDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => !open && setPendingDelete(null)}
        title={
          pendingDelete && pendingDelete.length > 1
            ? `Delete ${pendingDelete.length} images?`
            : 'Delete this image?'
        }
        description="The files are removed from disk. Posts and pages that use them will show no image there."
        confirmLabel="Delete"
        destructive
        onConfirm={async () => {
          if (!pendingDelete) return
          const result = await deleteMediaAction(pendingDelete)
          if (!result.ok) {
            toast.error(result.error)
            return false
          }
          toast.success(
            `Deleted ${result.data.deleted} image${result.data.deleted === 1 ? '' : 's'}`,
          )
          setEditing(null)
          setSelected(new Set())
          router.refresh()
        }}
      />
    </div>
  )
}

function MediaSheet({
  media,
  onOpenChange,
  onSaved,
  onDelete,
}: {
  media: MediaSummary | null
  onOpenChange: (open: boolean) => void
  onSaved: (media: MediaSummary) => void
  onDelete: (id: number) => void
}) {
  const form = useForm<MediaFormValues>({
    resolver: zodResolver(mediaFormSchema),
    defaultValues: { alt: '', caption: '', credit: '' },
  })
  const { register, handleSubmit, reset, setError, formState } = form
  const { errors, isSubmitting, isDirty } = formState
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (media) reset({ alt: media.alt, caption: media.caption, credit: media.credit })
  }, [media, reset])

  const submit = handleSubmit(async (values) => {
    if (!media) return
    const result = await updateMediaAction(media.id, values)
    if (!result.ok) {
      for (const [path, message] of Object.entries(result.fieldErrors ?? {})) {
        setError(path as keyof MediaFormValues, { type: 'server', message })
      }
      if (!result.fieldErrors) toast.error(result.error)
      return
    }
    toast.success('Image details saved')
    onSaved(result.data)
  })

  return (
    <Sheet open={media !== null} onOpenChange={onOpenChange}>
      <SheetContent className="w-full sm:max-w-lg">
        {media && (
          <form onSubmit={submit} className="flex h-full flex-col">
            <SheetHeader>
              <SheetTitle className="truncate">{media.filename}</SheetTitle>
              <SheetDescription>
                {media.width && media.height ? `${media.width}×${media.height} · ` : ''}
                {formatBytes(media.filesize)} · {media.mimeType.replace('image/', '').toUpperCase()}{' '}
                · Uploaded <LocalTime value={media.createdAt} />
              </SheetDescription>
            </SheetHeader>
            <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-5 *:animate-item">
              {media.url && (
                <a
                  href={media.url}
                  target="_blank"
                  rel="noreferrer"
                  className="block overflow-hidden rounded-lg bg-muted ring-1 ring-foreground/10"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- same-origin Payload file route */}
                  <img
                    src={media.url}
                    alt={media.alt}
                    className="mx-auto max-h-72 object-contain"
                  />
                </a>
              )}
              {media.url && (
                <div className="flex gap-2">
                  <Input
                    readOnly
                    value={media.url}
                    aria-label="File URL"
                    className="font-mono text-xs"
                    onFocus={(e) => e.target.select()}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label="Copy URL"
                    onClick={async () => {
                      await navigator.clipboard.writeText(
                        new URL(media.url!, window.location.origin).toString(),
                      )
                      setCopied(true)
                      setTimeout(() => setCopied(false), 1500)
                    }}
                  >
                    {copied ? <CheckIcon className="animate-pop text-success" /> : <CopyIcon />}
                  </Button>
                </div>
              )}
              <FieldGroup>
                <Field data-invalid={Boolean(errors.alt) || undefined}>
                  <FieldLabel htmlFor="media-alt">Alt text</FieldLabel>
                  <Input
                    id="media-alt"
                    aria-invalid={Boolean(errors.alt) || undefined}
                    {...register('alt')}
                  />
                  <FieldError errors={[errors.alt]} />
                </Field>
                <Field data-invalid={Boolean(errors.caption) || undefined}>
                  <FieldLabel htmlFor="media-caption">Caption</FieldLabel>
                  <Textarea id="media-caption" rows={2} {...register('caption')} />
                  <FieldError errors={[errors.caption]} />
                </Field>
                <Field data-invalid={Boolean(errors.credit) || undefined}>
                  <FieldLabel htmlFor="media-credit">Credit</FieldLabel>
                  <Input
                    id="media-credit"
                    placeholder="Photographer or source"
                    {...register('credit')}
                  />
                  <FieldError errors={[errors.credit]} />
                </Field>
              </FieldGroup>
            </div>
            <SheetFooter className="flex-row">
              <Button type="button" variant="destructive" onClick={() => onDelete(media.id)}>
                <Trash2Icon /> Delete
              </Button>
              <Button type="submit" className="ml-auto" disabled={isSubmitting || !isDirty}>
                {isSubmitting && <Spinner />}
                Save
              </Button>
            </SheetFooter>
          </form>
        )}
      </SheetContent>
    </Sheet>
  )
}
