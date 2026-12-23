import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'

import { DiskBreadcrumbs, DiskEntries, HiddenToggle } from '@/apps/files/components/disk-list'
import { LayoutToggle } from '@/apps/files/components/folder-browser'
import { SourceSwitch } from '@/apps/files/components/source-switch'
import { diskRoot, diskRootLabel, listDisk, statDisk } from '@/apps/files/disk'
import { diskViewHref, pathCrumbs, PathError } from '@/apps/files/paths'
import { FilesError } from '@/apps/files/types'
import { requireSession } from '@/auth/session'
import { FolderIcon, MonitorIcon } from '@/components/icons'
import { CrumbTrail } from '@/components/shell/crumbs'
import { EmptyState, PageContainer, PageHeader } from '@/components/shell/page'

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

const one = (value: string | string[] | undefined) =>
  (Array.isArray(value) ? value[0] : value) ?? ''

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const path = one((await searchParams).path)
  return { title: path.split('/').filter(Boolean).at(-1) ?? 'This computer' }
}

/** A folder of this machine, read only. */
export default async function DiskPage({ searchParams }: Props) {
  await requireSession()
  const params = await searchParams
  const hidden = one(params.hidden) === '1'
  const switcher = (
    <SourceSwitch current="disk" disk={diskRoot() ? { label: 'This computer' } : null} />
  )

  if (!diskRoot()) {
    return (
      <PageContainer>
        <div>{switcher}</div>
        <EmptyState
          icon={<MonitorIcon />}
          title="Browsing this computer is off"
          description="The system runs as root, so no home folder is shown. Set EXPLORER_ROOT to the folder to browse."
        />
      </PageContainer>
    )
  }

  let entry: Awaited<ReturnType<typeof statDisk>>
  let list: Awaited<ReturnType<typeof listDisk>>
  try {
    entry = await statDisk(one(params.path))
    if (entry.kind === 'file') redirect(diskViewHref(entry.path))
    if (entry.kind !== 'folder') notFound()
    list = await listDisk(entry.path, { hidden })
  } catch (error) {
    if (error instanceof PathError || error instanceof FilesError) notFound()
    throw error
  }

  const folders = list.entries.filter((e) => e.kind === 'folder').length
  const files = list.entries.length - folders
  const parts = [
    folders > 0 && `${folders} ${folders === 1 ? 'folder' : 'folders'}`,
    files > 0 && `${files} ${files === 1 ? 'file' : 'files'}`,
  ].filter(Boolean)
  const description = list.truncated
    ? `Showing the first ${list.entries.length.toLocaleString('en')} entries.`
    : parts.length > 0
      ? `${parts.join(', ')} · read only`
      : 'Nothing in this folder.'

  return (
    <PageContainer>
      <CrumbTrail crumbs={pathCrumbs(entry.path, { disk: true, hidden })} />
      <div className="grid gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          {switcher}
          <DiskBreadcrumbs root={diskRootLabel()} path={entry.path} hidden={hidden} />
        </div>
        <PageHeader title={entry.path ? entry.name : diskRootLabel()} description={description} />
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <HiddenToggle path={entry.path} hidden={hidden} />
        <div className="ml-auto">
          <LayoutToggle />
        </div>
      </div>
      {list.entries.length === 0 ? (
        <EmptyState
          icon={<FolderIcon />}
          title="This folder is empty"
          description={hidden ? 'There is nothing in it.' : 'Hidden files are not shown.'}
        />
      ) : (
        <DiskEntries entries={list.entries} hidden={hidden} />
      )}
    </PageContainer>
  )
}
