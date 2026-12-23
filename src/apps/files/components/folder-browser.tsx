'use client'

import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useRef, useState, type ReactNode } from 'react'
import { toast } from 'sonner'

import {
  ChevronDownIcon,
  CloudUploadIcon,
  DownloadIcon,
  FileUpIcon,
  FolderIcon,
  FolderPlusIcon,
  FolderUpIcon,
  LayoutGridIcon,
  ListIcon,
} from '@/components/icons'
import { EmptyState, PageHeader, SearchField } from '@/components/shell/page'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { createStoredChoice } from '@/lib/stored-choice'
import { cn } from '@/lib/utils'

import { zipHref } from '../paths'
import type { FileNode } from '../types'
import { NewFolderDialog } from './node-actions'
import { NodeGrid, NodeTable } from './node-list'
import { groupByTopFolder, readDrop } from './upload'
import { UploadPanel, useUploads } from './uploads'

const layoutChoice = createStoredChoice('files:layout', ['grid', 'list'] as const, 'grid')

/** Cards or rows, remembered in this browser. */
export function useLayout() {
  return [layoutChoice.useChoice(), layoutChoice.choose] as const
}

export function LayoutToggle() {
  const [layout, setLayout] = useLayout()
  return (
    <ToggleGroup
      value={[layout]}
      onValueChange={(value) => {
        const next = value[0]
        if (next === 'grid' || next === 'list') setLayout(next)
      }}
      aria-label="Layout"
      variant="outline"
      spacing={0}
    >
      <ToggleGroupItem value="grid" aria-label="Cards">
        <LayoutGridIcon />
      </ToggleGroupItem>
      <ToggleGroupItem value="list" aria-label="List">
        <ListIcon />
      </ToggleGroupItem>
    </ToggleGroup>
  )
}

/**
 * A folder's page below the header's breadcrumbs: title, upload and new-folder actions, search,
 * the folders and files, and a drop zone for files and whole folders.
 */
export function FolderBrowser({
  path,
  title,
  description,
  breadcrumbs,
  nodes,
  maxFileBytes,
}: {
  path: string
  title: string
  description: string
  breadcrumbs: ReactNode
  nodes: FileNode[]
  maxFileBytes: number
}) {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const [layout] = useLayout()
  const { jobs, upload, cancel, clear } = useUploads({ maxFileBytes })
  const filesInput = useRef<HTMLInputElement>(null)
  const folderInput = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const depth = useRef(0)

  // The sidebar's "New folder" links here with ?new=folder.
  const newFolderOpen = params.get('new') === 'folder'
  const [newFolder, setNewFolder] = useState(false)
  const setNewFolderOpen = (open: boolean) => {
    setNewFolder(open)
    if (!open && newFolderOpen) {
      const next = new URLSearchParams(params)
      next.delete('new')
      router.replace(next.size ? `${pathname}?${next}` : pathname, { scroll: false })
    }
  }

  const hasFiles = (event: React.DragEvent) => event.dataTransfer.types.includes('Files')

  const uploadButton = (
    <div className="flex">
      <Button className="rounded-r-none pr-3" onClick={() => filesInput.current?.click()}>
        <CloudUploadIcon /> Upload
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              className="rounded-l-none border-l border-l-primary-foreground/25 pr-3 pl-2.5"
              aria-label="More ways to upload"
            />
          }
        >
          <ChevronDownIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-48">
          <DropdownMenuItem onClick={() => filesInput.current?.click()}>
            <FileUpIcon /> Upload files
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => folderInput.current?.click()}>
            <FolderUpIcon /> Upload a folder
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )

  return (
    <div
      className="relative flex min-w-0 flex-1 flex-col gap-6"
      onDragEnter={(event) => {
        if (!hasFiles(event)) return
        event.preventDefault()
        depth.current++
        setDragging(true)
      }}
      onDragOver={(event) => {
        if (!hasFiles(event)) return
        event.preventDefault()
        event.dataTransfer.dropEffect = 'copy'
      }}
      onDragLeave={() => {
        depth.current = Math.max(0, depth.current - 1)
        if (depth.current === 0) setDragging(false)
      }}
      onDrop={(event) => {
        if (!hasFiles(event)) return
        event.preventDefault()
        depth.current = 0
        setDragging(false)
        // Entries must be taken now, before the event ends; readDrop does that synchronously.
        readDrop(event.dataTransfer)
          .then((picked) => upload(path, picked))
          .catch(() => toast.error('The dropped files could not be read.'))
      }}
    >
      <input
        ref={filesInput}
        type="file"
        multiple
        hidden
        onChange={(event) => {
          const files = Array.from(event.target.files ?? [])
          event.target.value = ''
          if (files.length > 0) void upload(path, { loose: files, folders: [] })
        }}
      />
      <input
        ref={folderInput}
        type="file"
        hidden
        // Not in React's types: lets the user pick a whole folder.
        {...{ webkitdirectory: '', directory: '' }}
        onChange={(event) => {
          const files = Array.from(event.target.files ?? [])
          event.target.value = ''
          if (files.length > 0) void upload(path, groupByTopFolder(files))
        }}
      />

      <div className="grid gap-2">
        {breadcrumbs}
        <PageHeader
          title={title}
          description={description}
          actions={
            <>
              {uploadButton}
              <Button variant="outline" onClick={() => setNewFolder(true)}>
                <FolderPlusIcon /> New folder
              </Button>
              {nodes.length > 0 && (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Download this folder as zip"
                  title="Download as zip"
                  nativeButton={false}
                  render={<a href={zipHref(path)} />}
                >
                  <DownloadIcon />
                </Button>
              )}
            </>
          }
        />
      </div>

      <div className="flex min-w-0 items-center gap-2">
        <form action="/-/files/search" className="min-w-0 flex-1 md:max-w-sm" role="search">
          {path && <input type="hidden" name="path" value={path} />}
          <SearchField
            name="q"
            placeholder={path ? `Search in ${title}` : 'Search all files'}
            aria-label={path ? `Search in ${title}` : 'Search all files'}
          />
        </form>
        <div className="ml-auto">
          <LayoutToggle />
        </div>
      </div>

      {nodes.length === 0 ? (
        <EmptyState
          icon={<FolderIcon />}
          title={path ? 'This folder is empty' : 'No files yet'}
          description="Upload files, or drop files and whole folders anywhere on this page. A dropped folder keeps its folders inside."
          action={
            <>
              <Button onClick={() => filesInput.current?.click()}>
                <FileUpIcon /> Upload files
              </Button>
              <Button variant="outline" onClick={() => folderInput.current?.click()}>
                <FolderUpIcon /> Upload a folder
              </Button>
            </>
          }
        />
      ) : layout === 'list' ? (
        <NodeTable nodes={nodes} />
      ) : (
        <NodeGrid nodes={nodes} />
      )}

      {/* Shown while files are dragged over the page. */}
      <div
        aria-hidden={!dragging}
        className={cn(
          'pointer-events-none fixed top-[calc(0.75rem+var(--safe-top))] right-[calc(0.75rem+var(--safe-right))] bottom-[max(0.75rem,var(--safe-bottom))] left-[calc(0.75rem+var(--safe-left))] z-30 grid place-items-center rounded-3xl border-2 border-dashed border-primary/60 bg-primary/8 opacity-0 transition-opacity duration-150',
          dragging && 'opacity-100',
        )}
      >
        <div className="glass-strong flex items-center gap-3 rounded-full px-5 py-3 font-medium">
          <CloudUploadIcon className="size-5 text-primary" />
          Drop to upload into {path ? `“${title}”` : 'All files'}
        </div>
      </div>

      <NewFolderDialog
        parent={path}
        open={newFolder || newFolderOpen}
        onOpenChange={setNewFolderOpen}
      />
      <UploadPanel jobs={jobs} onCancel={cancel} onClear={clear} />
    </div>
  )
}

/** Breadcrumbs of a folder: All files › Photos › 2024. Each is a link but the last. */
export function FolderBreadcrumbs({
  path,
  linkLast = false,
}: {
  path: string
  linkLast?: boolean
}) {
  const names = path ? path.split('/') : []
  const crumbs = [
    { label: 'All files', path: '' },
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
                  href={
                    crumb.path
                      ? `/-/files?${new URLSearchParams({ path: crumb.path })}`
                      : '/-/files'
                  }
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
