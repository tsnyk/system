import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'

import { DiskBreadcrumbs, DiskIcon } from '@/apps/files/components/disk-list'
import { TextEditor } from '@/apps/files/components/text-editor'
import { diskRootLabel, statDisk } from '@/apps/files/disk'
import { diskVersion, diskWritable } from '@/apps/files/edit'
import { previewKind, TEXT_PREVIEW_BYTES } from '@/apps/files/mime'
import { diskBrowseHref, diskRawHref, parentPath, pathCrumbs, PathError } from '@/apps/files/paths'
import { readTextStartAt } from '@/apps/files/storage'
import { FilesError } from '@/apps/files/types'
import { requireSession } from '@/auth/session'
import { DownloadIcon } from '@/components/icons'
import { LocalTime } from '@/components/local-time'
import { CrumbTrail } from '@/components/shell/crumbs'
import {
  DetailLayout,
  EmptyState,
  FactList,
  PageContainer,
  PageHeader,
} from '@/components/shell/page'
import { Button } from '@/components/ui/button'
import { formatBytes } from '@/lib/format'

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

const one = (value: string | string[] | undefined) =>
  (Array.isArray(value) ? value[0] : value) ?? ''

type Entry = Awaited<ReturnType<typeof statDisk>>

async function load(raw: string): Promise<Entry> {
  try {
    const entry = await statDisk(raw)
    if (entry.kind === 'folder') redirect(diskBrowseHref(entry.path))
    if (entry.kind !== 'file') notFound()
    return entry
  } catch (error) {
    if (error instanceof PathError || error instanceof FilesError) notFound()
    throw error
  }
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const path = one((await searchParams).path)
  return { title: path.split('/').filter(Boolean).at(-1) ?? 'File' }
}

/** A file of this machine: preview and details; text files can be edited where the system may write. */
export default async function DiskFilePage({ searchParams }: Props) {
  await requireSession()
  const entry = await load(one((await searchParams).path))
  const folder = parentPath(entry.path)
  const mime = entry.mime ?? 'application/octet-stream'
  const kind = previewKind(entry.name, mime)
  const writable = await diskWritable(entry.absolute)

  return (
    <PageContainer>
      <CrumbTrail
        crumbs={pathCrumbs(entry.path, { disk: true, file: true, hidden: entry.hidden })}
      />
      <div className="grid gap-2">
        <DiskBreadcrumbs root={diskRootLabel()} path={folder} hidden={entry.hidden} linkLast />
        <PageHeader
          title={<span className="break-all">{entry.name}</span>}
          description={[formatBytes(entry.size ?? 0), mime, !writable && 'read only']
            .filter(Boolean)
            .join(' · ')}
          actions={
            <Button nativeButton={false} render={<a href={diskRawHref(entry.path, true)} />}>
              <DownloadIcon /> Download
            </Button>
          }
        />
      </div>
      <DetailLayout
        aside={
          <FactList
            title="Details"
            items={[
              {
                label: 'Size',
                value: `${formatBytes(entry.size ?? 0)} (${(entry.size ?? 0).toLocaleString('en')} bytes)`,
              },
              { label: 'Type', value: mime },
              {
                label: 'Folder',
                value: <span className="break-all">{folder || diskRootLabel()}</span>,
              },
              { label: 'Changed', value: <LocalTime value={entry.modifiedAt} /> },
              { label: 'Link', value: entry.link ? 'Yes' : null },
            ]}
          />
        }
      >
        <Preview entry={entry} kind={kind} />
      </DetailLayout>
    </PageContainer>
  )
}

const frame = 'overflow-hidden rounded-2xl bg-card ring-1 ring-foreground/8 dark:ring-foreground/10'

async function Preview({ entry, kind }: { entry: Entry; kind: ReturnType<typeof previewKind> }) {
  const src = diskRawHref(entry.path)
  if (kind === 'image') {
    return (
      <div className={`${frame} grid place-items-center bg-muted/40 p-2`}>
        {/* eslint-disable-next-line @next/next/no-img-element -- private file, served by our own route */}
        <img
          src={src}
          alt={entry.name}
          className="max-h-[75dvh] w-auto max-w-full rounded-lg object-contain"
        />
      </div>
    )
  }
  if (kind === 'pdf') {
    return (
      <div className={frame}>
        <iframe src={src} title={entry.name} className="block h-[75dvh] w-full bg-muted" />
      </div>
    )
  }
  if (kind === 'video') {
    return (
      <div className={`${frame} bg-black`}>
        <video src={src} controls preload="metadata" className="block max-h-[75dvh] w-full" />
      </div>
    )
  }
  if (kind === 'audio') {
    return (
      <div className={`${frame} grid gap-4 p-5`}>
        <audio src={src} controls preload="metadata" className="w-full" />
      </div>
    )
  }
  if (kind === 'text') {
    const { text, truncated, binary } = await readTextStartAt(
      entry.absolute,
      TEXT_PREVIEW_BYTES,
    ).catch(() => ({ text: '', truncated: false, binary: true }))
    if (!binary && !truncated) {
      return (
        <TextEditor
          source="disk"
          path={entry.path}
          initial={text}
          version={diskVersion(entry.modifiedAt)}
          editable={await diskWritable(entry.absolute)}
        />
      )
    }
    if (!binary) {
      return (
        <div className={frame}>
          <pre className="max-h-[75dvh] overflow-auto p-5 font-mono text-xs leading-5 break-words whitespace-pre-wrap">
            {text}
          </pre>
          {truncated && (
            <p className="type-caption border-t bg-muted/50 px-5 py-3 text-muted-foreground">
              Showing the first {formatBytes(TEXT_PREVIEW_BYTES)}. Download the file to see all of
              it.
            </p>
          )}
        </div>
      )
    }
  }
  return (
    <EmptyState
      icon={<DiskIcon entry={entry} />}
      title="No preview"
      description="This kind of file cannot be shown here. Download it to open it."
      action={
        <Button nativeButton={false} render={<a href={diskRawHref(entry.path, true)} />}>
          <DownloadIcon /> Download
        </Button>
      }
    />
  )
}
