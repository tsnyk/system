import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'

import { FolderBreadcrumbs } from '@/apps/files/components/folder-browser'
import { NodeButtons } from '@/apps/files/components/node-actions'
import { NodeIcon } from '@/apps/files/components/node-visual'
import { TextEditor } from '@/apps/files/components/text-editor'
import { previewKind, TEXT_PREVIEW_BYTES } from '@/apps/files/mime'
import {
  apiPath,
  browseHref,
  normalizePath,
  parentPath,
  pathCrumbs,
  PathError,
  rawHref,
} from '@/apps/files/paths'
import { openStoredFile, filesRepo } from '@/apps/files/service'
import { readTextStart } from '@/apps/files/storage'
import { FilesError, type StoredFile } from '@/apps/files/types'
import { requireSession } from '@/auth/session'
import { CopyButton } from '@/components/copy-button'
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
import { getEnv } from '@/lib/env'
import { formatBytes } from '@/lib/format'

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

const one = (value: string | string[] | undefined) =>
  (Array.isArray(value) ? value[0] : value) ?? ''

async function load(raw: string): Promise<StoredFile> {
  let path: string
  try {
    path = normalizePath(raw)
  } catch (error) {
    if (error instanceof PathError) notFound()
    throw error
  }
  if (!path) redirect('/-/files')
  try {
    return await openStoredFile(path)
  } catch (error) {
    if (!(error instanceof FilesError)) throw error
    // A folder's address on the file page: show the folder.
    if ((await filesRepo.get(path))?.kind === 'folder') redirect(browseHref(path))
    notFound()
  }
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const path = one((await searchParams).path)
  return { title: path.split('/').filter(Boolean).at(-1) ?? 'File' }
}

export default async function FilePage({ searchParams }: Props) {
  await requireSession()
  const file = await load(one((await searchParams).path))
  // What the browser gets: everything but the name of the bytes on disk.
  const { blob: _blob, ...node } = file
  void _blob
  const folder = parentPath(file.path)
  const kind = previewKind(file.name, file.mime)
  const apiUrl = `${getEnv().PUBLIC_SERVER_URL}${apiPath('raw', file.path)}`

  return (
    <PageContainer>
      <CrumbTrail crumbs={pathCrumbs(file.path, { file: true })} />
      <div className="grid gap-2">
        <FolderBreadcrumbs path={folder} linkLast />
        <PageHeader
          title={<span className="break-all">{file.name}</span>}
          description={`${formatBytes(file.size)} · ${file.mime}`}
          actions={
            <>
              <Button nativeButton={false} render={<a href={rawHref(file.path, true)} />}>
                <DownloadIcon /> Download
              </Button>
              <NodeButtons node={node} />
            </>
          }
        />
      </div>

      <DetailLayout
        aside={
          <>
            <FactList
              title="Details"
              items={[
                {
                  label: 'Size',
                  value: `${formatBytes(file.size)} (${file.size.toLocaleString('en')} bytes)`,
                },
                { label: 'Type', value: file.mime },
                {
                  label: 'Folder',
                  value: (
                    <Link
                      href={browseHref(folder)}
                      className="break-all underline-offset-4 hover:underline"
                    >
                      {folder || 'All files'}
                    </Link>
                  ),
                },
                { label: 'Changed', value: <LocalTime value={file.updatedAt} /> },
                { label: 'Added', value: <LocalTime value={file.createdAt} /> },
                {
                  label: 'SHA-256',
                  value: <span className="font-mono text-xs break-all">{file.sha256}</span>,
                },
              ]}
            />
            <div className="grid gap-3 rounded-2xl bg-card p-5 ring-1 ring-foreground/8 dark:ring-foreground/10">
              <div className="grid gap-0.5">
                <h2 className="type-card-title">API address</h2>
                <p className="type-caption text-muted-foreground">
                  With the API key in <code className="font-mono">Authorization: Bearer …</code>
                </p>
              </div>
              <div className="flex min-w-0 items-center gap-2">
                <code className="min-w-0 flex-1 rounded-[10px] bg-muted px-3 py-2 font-mono text-xs break-all">
                  {apiUrl}
                </code>
                <CopyButton value={apiUrl} label="Copy API address" />
              </div>
            </div>
          </>
        }
      >
        <Preview file={file} kind={kind} />
      </DetailLayout>
    </PageContainer>
  )
}

const frame = 'overflow-hidden rounded-2xl bg-card ring-1 ring-foreground/8 dark:ring-foreground/10'

async function Preview({ file, kind }: { file: StoredFile; kind: ReturnType<typeof previewKind> }) {
  const src = rawHref(file.path)
  if (kind === 'image') {
    return (
      <div className={`${frame} grid place-items-center bg-muted/40 p-2`}>
        {/* eslint-disable-next-line @next/next/no-img-element -- private file, served by our own route */}
        <img
          src={src}
          alt={file.name}
          className="max-h-[75dvh] w-auto max-w-full rounded-lg object-contain"
        />
      </div>
    )
  }
  if (kind === 'pdf') {
    return (
      <div className={frame}>
        <iframe src={src} title={file.name} className="block h-[75dvh] w-full bg-muted" />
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
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-[10px] bg-muted text-muted-foreground">
            <NodeIcon node={file} className="size-5" />
          </span>
          <span className="type-card-title min-w-0 truncate">{file.name}</span>
        </div>
        <audio src={src} controls preload="metadata" className="w-full" />
      </div>
    )
  }
  if (kind === 'text') {
    const { text, truncated, binary } = await readTextStart(file.blob, TEXT_PREVIEW_BYTES)
    if (!binary && !truncated) {
      return (
        <TextEditor
          source="stored"
          path={file.path}
          initial={text}
          version={file.sha256}
          editable
        />
      )
    }
    if (!binary) {
      return (
        <div className={frame}>
          <pre className="max-h-[75dvh] overflow-auto p-5 font-mono text-xs leading-5 whitespace-pre-wrap break-words">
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
      icon={<NodeIcon node={file} />}
      title="No preview"
      description="This kind of file cannot be shown here. Download it to open it."
      action={
        <Button nativeButton={false} render={<a href={rawHref(file.path, true)} />}>
          <DownloadIcon /> Download
        </Button>
      }
    />
  )
}
