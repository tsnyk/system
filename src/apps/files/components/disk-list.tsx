'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'

import {
  FileIcon,
  FileTextIcon,
  FolderIcon,
  ImageIcon,
  LinkIcon,
  PlayIcon,
} from '@/components/icons'
import { LocalTime } from '@/components/local-time'
import { CardGrid } from '@/components/shell/page'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { formatBytes } from '@/lib/format'
import { cn } from '@/lib/utils'

import type { DiskEntry } from '../disk'
import { previewKind } from '../mime'
import { diskBrowseHref, diskRawHref, diskViewHref } from '../paths'
import { useLayout } from './folder-browser'

/** Pictures smaller than this are shown as their own thumbnail. */
const THUMBNAIL_MAX_BYTES = 8 * 1024 * 1024

const hrefOf = (entry: DiskEntry, hidden: boolean) =>
  entry.kind === 'folder' ? diskBrowseHref(entry.path, { hidden }) : diskViewHref(entry.path)

export function DiskIcon({ entry, className }: { entry: DiskEntry; className?: string }) {
  if (entry.kind === 'folder') return <FolderIcon className={className} />
  const kind = previewKind(entry.name, entry.mime ?? '')
  if (kind === 'image') return <ImageIcon className={className} />
  if (kind === 'audio' || kind === 'video') return <PlayIcon className={className} />
  if (kind === 'text' || kind === 'pdf') return <FileTextIcon className={className} />
  return <FileIcon className={className} />
}

const summary = (entry: DiskEntry) =>
  entry.kind === 'folder'
    ? 'Folder'
    : entry.kind === 'file'
      ? formatBytes(entry.size ?? 0)
      : 'Special file'

/** A folder of this machine, as cards or rows (the same choice as for stored files). */
export function DiskEntries({ entries, hidden }: { entries: DiskEntry[]; hidden: boolean }) {
  const [layout] = useLayout()
  return layout === 'list' ? (
    <DiskTable entries={entries} hidden={hidden} />
  ) : (
    <DiskGrid entries={entries} hidden={hidden} />
  )
}

function Name({ entry }: { entry: DiskEntry }) {
  return (
    <span
      className={cn('flex min-w-0 items-center gap-1.5', entry.hidden && 'text-muted-foreground')}
    >
      <span className="truncate" title={entry.name}>
        {entry.name}
      </span>
      {entry.link && (
        <LinkIcon className="size-3.5 shrink-0 text-muted-foreground" aria-label="Link" />
      )}
    </span>
  )
}

function DiskGrid({ entries, hidden }: { entries: DiskEntry[]; hidden: boolean }) {
  return (
    <CardGrid min="xs" list className="sm:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))]">
      {entries.map((entry) => {
        const thumbnail =
          entry.kind === 'file' &&
          previewKind(entry.name, entry.mime ?? '') === 'image' &&
          (entry.size ?? Infinity) <= THUMBNAIL_MAX_BYTES
        const content = (
          <>
            <span className="relative grid aspect-[4/3] place-items-center overflow-hidden rounded-[10px] bg-muted text-muted-foreground">
              {thumbnail ? (
                // eslint-disable-next-line @next/next/no-img-element -- private files, served by our own route
                <img
                  src={diskRawHref(entry.path)}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="absolute inset-0 size-full object-cover"
                />
              ) : (
                <DiskIcon
                  entry={entry}
                  className={cn('size-10', entry.kind === 'folder' && 'text-primary')}
                />
              )}
            </span>
            <span className="grid min-w-0 gap-0.5 px-2 pb-2">
              <span className="type-card-title">
                <Name entry={entry} />
              </span>
              <span className="type-caption truncate text-muted-foreground">{summary(entry)}</span>
            </span>
          </>
        )
        return (
          <li
            key={entry.path}
            className="relative min-w-0 rounded-2xl bg-card p-2 ring-1 ring-foreground/8 transition-colors duration-150 has-[a:hover]:bg-[color-mix(in_oklch,var(--card),var(--foreground)_4%)] dark:ring-foreground/10"
          >
            {entry.kind === 'other' ? (
              <div className="grid gap-2 opacity-70">{content}</div>
            ) : (
              <Link
                href={hrefOf(entry, hidden)}
                className="grid gap-2 rounded-[10px] outline-none focus-visible:ring-3 focus-visible:ring-ring/60"
              >
                {content}
              </Link>
            )}
          </li>
        )
      })}
    </CardGrid>
  )
}

function DiskTable({ entries, hidden }: { entries: DiskEntry[]; hidden: boolean }) {
  return (
    <div className="overflow-hidden rounded-2xl bg-card ring-1 ring-foreground/8 dark:ring-foreground/10">
      <div
        aria-hidden="true"
        className="type-caption hidden grid-cols-[minmax(0,1fr)_6rem_9rem] items-center gap-4 border-b px-4 py-2.5 text-muted-foreground sm:grid"
      >
        <span>Name</span>
        <span className="text-right">Size</span>
        <span>Changed</span>
      </div>
      <ul className="stagger divide-y">
        {entries.map((entry) => {
          const name = (
            <>
              <span className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-muted text-muted-foreground">
                <DiskIcon
                  entry={entry}
                  className={entry.kind === 'folder' ? 'size-5 text-primary' : 'size-5'}
                />
              </span>
              <span className="min-w-0 font-medium">
                <Name entry={entry} />
              </span>
            </>
          )
          return (
            <li
              key={entry.path}
              className="relative grid grid-cols-[minmax(0,1fr)] items-center gap-4 px-4 py-2 transition-colors duration-150 has-[a:hover]:bg-foreground/4 sm:grid-cols-[minmax(0,1fr)_6rem_9rem]"
            >
              {entry.kind === 'other' ? (
                <span className="flex min-h-10 min-w-0 items-center gap-3 opacity-70">{name}</span>
              ) : (
                <Link
                  href={hrefOf(entry, hidden)}
                  className="flex min-h-10 min-w-0 items-center gap-3 rounded-[10px] outline-none after:absolute after:inset-0 focus-visible:ring-3 focus-visible:ring-ring/60"
                >
                  {name}
                </Link>
              )}
              <span className="hidden text-right text-muted-foreground tabular-nums sm:block">
                {entry.kind === 'file' ? formatBytes(entry.size ?? 0) : '—'}
              </span>
              <span className="hidden truncate text-muted-foreground sm:block">
                <LocalTime value={entry.modifiedAt} />
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** Shows or hides files whose name starts with a dot. */
export function HiddenToggle({ path, hidden }: { path: string; hidden: boolean }) {
  const router = useRouter()
  return (
    <div className="flex items-center gap-2">
      <Switch
        id="disk-hidden"
        checked={hidden}
        onCheckedChange={(checked) => router.replace(diskBrowseHref(path, { hidden: checked }))}
      />
      <Label htmlFor="disk-hidden" className="text-muted-foreground">
        Hidden files
      </Label>
    </div>
  )
}

/** Breadcrumbs of a folder of this machine: home › Projects › system. */
export function DiskBreadcrumbs({
  root,
  path,
  hidden,
  linkLast = false,
}: {
  root: string
  path: string
  hidden: boolean
  linkLast?: boolean
}) {
  const names = path ? path.split('/') : []
  const crumbs = [
    { label: root, path: '' },
    ...names.map((name, i) => ({ label: name, path: names.slice(0, i + 1).join('/') })),
  ]
  return (
    <nav aria-label="Folder" className="min-w-0">
      <ol className="flex min-w-0 flex-wrap items-center gap-1 text-muted-foreground">
        {crumbs.map((crumb, index) => {
          const last = index === crumbs.length - 1
          return (
            <li key={crumb.path || '/'} className="flex min-w-0 items-center gap-1">
              {index > 0 && <span aria-hidden="true">/</span>}
              {last && !linkLast ? (
                <span aria-current="page" className="max-w-[16rem] truncate text-foreground">
                  {crumb.label}
                </span>
              ) : (
                <Link
                  href={diskBrowseHref(crumb.path, { hidden })}
                  className="max-w-[16rem] truncate rounded-md px-1 transition-colors duration-150 outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/60"
                >
                  {crumb.label}
                </Link>
              )}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
