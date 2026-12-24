import type { Metadata } from 'next'

import Link from '@/apps/immich/components/link'
import { ImmichPage } from '@/apps/immich/components/page'
import { panelClass } from '@/apps/immich/components/panel'
import { assetToTile } from '@/apps/immich/components/timeline/photo-grid'
import { PhotoSet } from '@/apps/immich/components/timeline/photo-set'
import { ImmichProblem } from '@/apps/immich/components/problem'
import { IMMICH_PATH } from '@/apps/immich/href'
import { folderContent, getFolder, getFolderPaths } from '@/apps/immich/server/library'
import { requireSession } from '@/auth/session'
import { ChevronRightIcon, FolderIcon } from '@/components/icons'
import { EmptyState } from '@/components/shell/page'
import { cn } from '@/lib/utils'

export const metadata: Metadata = { title: 'Folders' }

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

const HREF = `${IMMICH_PATH}/folders`
const folderHref = (path: string) => (path ? `${HREF}?${new URLSearchParams({ path })}` : HREF)

export default async function ImmichFoldersPage({ searchParams }: Props) {
  await requireSession()
  const { path } = await searchParams
  return (
    <ImmichPage wide title="Folders" description="Your files as they lie on the disk of Immich.">
      <Folder path={typeof path === 'string' ? path : ''} />
    </ImmichPage>
  )
}

async function Folder({ path }: { path: string }) {
  const paths = await getFolderPaths()
  if (!paths.ok) return <ImmichProblem error={paths.error} retryHref={HREF} />
  const { folders, own, exists } = folderContent(paths.data, path)
  const assets = own === null ? null : await getFolder(own)
  const parts = path.split('/').filter(Boolean)

  return (
    <>
      <nav aria-label="Folder" className="-m-1 scroll-strip p-1">
        <ol className="flex items-center gap-1 text-sm whitespace-nowrap">
          {['', ...parts].map((name, i) => (
            <li key={i} className="flex items-center gap-1">
              {i > 0 && <ChevronRightIcon className="size-4 text-muted-foreground" />}
              <Link
                href={folderHref(parts.slice(0, i).join('/'))}
                aria-current={i === parts.length ? 'page' : undefined}
                className={cn(
                  'flex h-10 items-center rounded-lg px-2 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring',
                  i === parts.length ? 'font-medium' : 'text-muted-foreground',
                )}
              >
                {i === 0 ? 'All folders' : name}
              </Link>
            </li>
          ))}
        </ol>
      </nav>
      {folders.length > 0 && (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,13rem),1fr))] gap-3">
          {folders.map((folder) => (
            <li key={folder.path} className="min-w-0">
              <Link
                href={folderHref(folder.path)}
                className={cn(
                  panelClass,
                  'flex h-14 items-center gap-3 px-4 font-medium outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring',
                )}
              >
                <FolderIcon className="size-5 shrink-0 text-primary" />
                <span className="truncate">{folder.name}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {assets && !assets.ok && (
        <ImmichProblem error={assets.error} retryHref={folderHref(parts.join('/'))} />
      )}
      {assets?.ok && <PhotoSet key={path} items={assets.data.map(assetToTile)} />}
      {(!exists || (folders.length === 0 && !assets)) && (
        <EmptyState
          icon={<FolderIcon />}
          title={exists ? 'No folders yet' : 'This folder is not there'}
          description={
            exists
              ? 'They appear with your first photos.'
              : 'It may have been moved or renamed in Immich.'
          }
        />
      )}
    </>
  )
}
