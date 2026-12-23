import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'

import { FolderBreadcrumbs, FolderBrowser } from '@/apps/files/components/folder-browser'
import { SourceSwitch } from '@/apps/files/components/source-switch'
import { diskRoot } from '@/apps/files/disk'
import { normalizePath, pathCrumbs, PathError, viewHref } from '@/apps/files/paths'
import { filesRepo } from '@/apps/files/service'
import { maxFileBytes } from '@/apps/files/storage'
import { requireSession } from '@/auth/session'
import { CrumbTrail } from '@/components/shell/crumbs'
import { PageContainer } from '@/components/shell/page'
import { formatBytes } from '@/lib/format'

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

const one = (value: string | string[] | undefined) =>
  (Array.isArray(value) ? value[0] : value) ?? ''

function folderPath(raw: string): string | null {
  try {
    return normalizePath(raw)
  } catch (error) {
    if (error instanceof PathError) return null
    throw error
  }
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const path = folderPath(one((await searchParams).path))
  return { title: path ? path.split('/').at(-1) : 'All files' }
}

export default async function FilesPage({ searchParams }: Props) {
  await requireSession()
  const path = folderPath(one((await searchParams).path))
  if (path === null) notFound()

  const node = path ? await filesRepo.get(path) : null
  // A file's address in the folder view: show the file.
  if (node?.kind === 'file') redirect(viewHref(path))
  const nodes = await filesRepo.list(path)
  if (!nodes) notFound()

  const folders = nodes.filter((n) => n.kind === 'folder').length
  const files = nodes.length - folders
  const bytes = nodes.reduce((sum, n) => sum + (n.size ?? 0), 0)
  const parts = [
    folders > 0 && `${folders} ${folders === 1 ? 'folder' : 'folders'}`,
    files > 0 && `${files} ${files === 1 ? 'file' : 'files'} (${formatBytes(bytes)})`,
  ].filter(Boolean)
  const description =
    parts.length > 0
      ? parts.join(', ')
      : path
        ? 'Nothing in this folder yet.'
        : 'Keep files and folders here, and reach them with the API key.'

  return (
    <PageContainer>
      <CrumbTrail crumbs={pathCrumbs(path)} />
      <FolderBrowser
        path={path}
        title={node?.name ?? 'All files'}
        description={description}
        breadcrumbs={
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            <SourceSwitch current="stored" disk={diskRoot() ? { label: 'This computer' } : null} />
            {path && <FolderBreadcrumbs path={path} />}
          </div>
        }
        nodes={nodes}
        maxFileBytes={maxFileBytes()}
      />
    </PageContainer>
  )
}
