'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useState, useTransition, type ReactNode } from 'react'
import { toast } from 'sonner'

import {
  DownloadIcon,
  EllipsisIcon,
  FolderIcon,
  FolderOpenIcon,
  MoveIcon,
  PencilIcon,
  SearchIcon,
  Trash2Icon,
} from '@/components/icons'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { Spinner } from '@/components/ui/spinner'
import { cn } from '@/lib/utils'

import {
  createFolderAction,
  deleteAction,
  listFoldersAction,
  moveAction,
  renameAction,
} from '../actions'
import { browseHref, isWithin, nameProblem, parentPath, rawHref, viewHref, zipHref } from '../paths'
import type { FileNode } from '../types'

type Dialogs = 'rename' | 'move' | 'delete' | null

/** Rename, move and delete dialogs for one node, opened from a menu or from buttons. */
function useNodeDialogs(node: FileNode, { afterDelete }: { afterDelete?: string } = {}) {
  const [open, setOpen] = useState<Dialogs>(null)
  const dialogs = (
    <>
      <RenameDialog
        node={node}
        open={open === 'rename'}
        onOpenChange={(o) => setOpen(o ? 'rename' : null)}
      />
      <MoveDialog
        node={node}
        open={open === 'move'}
        onOpenChange={(o) => setOpen(o ? 'move' : null)}
      />
      <DeleteDialog
        node={node}
        open={open === 'delete'}
        onOpenChange={(o) => setOpen(o ? 'delete' : null)}
        afterDelete={afterDelete}
      />
    </>
  )
  return { setOpen, dialogs }
}

/** The "…" menu on a card or row. */
export function NodeMenu({ node, className }: { node: FileNode; className?: string }) {
  const router = useRouter()
  const { setOpen, dialogs } = useNodeDialogs(node)
  const isFolder = node.kind === 'folder'
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              className={className}
              aria-label={`Actions for ${node.name}`}
            />
          }
        >
          <EllipsisIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-44">
          <DropdownMenuItem
            onClick={() => router.push(isFolder ? browseHref(node.path) : viewHref(node.path))}
          >
            <FolderOpenIcon /> Open
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => {
              window.location.href = isFolder ? zipHref(node.path) : rawHref(node.path, true)
            }}
          >
            <DownloadIcon /> {isFolder ? 'Download as zip' : 'Download'}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => setOpen('rename')}>
            <PencilIcon /> Rename
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setOpen('move')}>
            <MoveIcon /> Move
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => setOpen('delete')}>
            <Trash2Icon /> Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {dialogs}
    </>
  )
}

/** The same actions as buttons, for a file's own page. */
export function NodeButtons({ node }: { node: FileNode }) {
  const { setOpen, dialogs } = useNodeDialogs(node, {
    afterDelete: browseHref(parentPath(node.path)),
  })
  return (
    <>
      <Button variant="outline" onClick={() => setOpen('rename')}>
        <PencilIcon /> Rename
      </Button>
      <Button variant="outline" onClick={() => setOpen('move')}>
        <MoveIcon /> Move
      </Button>
      <Button variant="destructive" onClick={() => setOpen('delete')}>
        <Trash2Icon /> Delete
      </Button>
      {dialogs}
    </>
  )
}

interface DialogProps {
  node: FileNode
  open: boolean
  onOpenChange: (open: boolean) => void
}

/** A name field with its check, shared by "Rename" and "New folder". */
function NameDialog({
  open,
  onOpenChange,
  title,
  description,
  initial,
  submitLabel,
  submit,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: ReactNode
  initial: string
  submitLabel: string
  submit: (name: string) => Promise<string | null>
}) {
  const [name, setName] = useState(initial)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  // Fresh each time it opens, however it was opened.
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setName(initial)
      setError(null)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form
          className="grid gap-5"
          onSubmit={(event) => {
            event.preventDefault()
            const problem = nameProblem(name.trim())
            if (problem) {
              setError(problem)
              return
            }
            startTransition(async () => {
              try {
                const failure = await submit(name.trim())
                if (failure) setError(failure)
                else onOpenChange(false)
              } catch {
                setError('Could not reach the server. Try again.')
              }
            })
          }}
        >
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          <Field data-invalid={error ? true : undefined}>
            <FieldLabel htmlFor="files-name">Name</FieldLabel>
            <Input
              id="files-name"
              value={name}
              autoFocus
              autoComplete="off"
              aria-invalid={error ? true : undefined}
              onChange={(event) => {
                setName(event.target.value)
                setError(null)
              }}
              onFocus={(event) => {
                // Select the name without its extension, as file managers do.
                const dot = event.target.value.lastIndexOf('.')
                event.target.setSelectionRange(0, dot > 0 ? dot : event.target.value.length)
              }}
            />
            {error && <FieldError>{error}</FieldError>}
          </Field>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" type="button" disabled={pending} />}>
              Cancel
            </DialogClose>
            <Button type="submit" disabled={pending}>
              {pending && <Spinner />} {submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function RenameDialog({ node, open, onOpenChange }: DialogProps) {
  const router = useRouter()
  return (
    <NameDialog
      open={open}
      onOpenChange={onOpenChange}
      title={node.kind === 'folder' ? 'Rename folder' : 'Rename file'}
      description={<>A new name for “{node.name}”. Links to its old path stop working.</>}
      initial={node.name}
      submitLabel="Rename"
      submit={async (name) => {
        const result = await renameAction(node.path, name)
        if (!result.ok) return result.error
        toast.success('Renamed.')
        // On a file's own page, its address changes with its name.
        if (window.location.pathname === '/-/files/view') router.replace(viewHref(result.data.path))
        else router.refresh()
        return null
      }}
    />
  )
}

/** "New folder" in the current folder. */
export function NewFolderDialog({
  parent,
  open,
  onOpenChange,
}: {
  parent: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const router = useRouter()
  return (
    <NameDialog
      open={open}
      onOpenChange={onOpenChange}
      title="New folder"
      description={parent ? <>Inside “{parent.split('/').at(-1)}”.</> : 'In the top folder.'}
      initial="New folder"
      submitLabel="Create"
      submit={async (name) => {
        const result = await createFolderAction(parent, name, true)
        if (!result.ok) return result.error
        toast.success(`Folder “${result.data.name}” created.`)
        router.refresh()
        return null
      }}
    />
  )
}

function MoveDialog({ node, open, onOpenChange }: DialogProps) {
  const router = useRouter()
  const [folders, setFolders] = useState<string[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState('')
  const [target, setTarget] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const current = parentPath(node.path)

  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setFolders(null)
      setError(null)
      setFilter('')
      setTarget(null)
    }
  }
  useEffect(() => {
    if (!open) return
    let live = true
    listFoldersAction()
      .then((result) => {
        if (!live) return
        if (result.ok) setFolders(result.data)
        else setError(result.error)
      })
      .catch(() => live && setError('Could not reach the server. Try again.'))
    return () => {
      live = false
    }
  }, [open])

  const choices = useMemo(() => {
    const all = ['', ...(folders ?? [])].filter(
      // A folder cannot go into itself or a folder inside it.
      (folder) => node.kind !== 'folder' || !isWithin(folder, node.path),
    )
    const words = filter.toLowerCase().split(/\s+/).filter(Boolean)
    return all.filter((folder) =>
      words.every((word) => (folder || 'all files').toLowerCase().includes(word)),
    )
  }, [folders, filter, node])

  const move = () =>
    startTransition(async () => {
      if (target === null) return
      try {
        const result = await moveAction(node.path, target)
        if (!result.ok) {
          setError(result.error)
          return
        }
        toast.success(`Moved to “${target ? target.split('/').at(-1) : 'All files'}”.`)
        onOpenChange(false)
        if (window.location.pathname === '/-/files/view') router.replace(viewHref(result.data.path))
        else router.refresh()
      } catch {
        setError('Could not reach the server. Try again.')
      }
    })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Move “{node.name}”</DialogTitle>
          <DialogDescription>Choose the folder it goes into.</DialogDescription>
        </DialogHeader>
        <InputGroup>
          <InputGroupAddon>
            <SearchIcon />
          </InputGroupAddon>
          <InputGroupInput
            type="search"
            placeholder="Find a folder"
            aria-label="Find a folder"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
          />
        </InputGroup>
        <div
          role="listbox"
          aria-label="Folders"
          className="-mx-1 grid max-h-72 min-h-24 content-start gap-0.5 overflow-y-auto overscroll-contain px-1"
        >
          {folders === null && !error && (
            <div className="flex items-center justify-center gap-2 py-8 text-muted-foreground">
              <Spinner /> Loading folders
            </div>
          )}
          {folders !== null && choices.length === 0 && (
            <p className="py-8 text-center text-muted-foreground">No folder matches.</p>
          )}
          {folders !== null &&
            choices.map((folder) => {
              const here = folder === current
              return (
                <button
                  key={folder || '/'}
                  type="button"
                  role="option"
                  aria-selected={target === folder}
                  disabled={here}
                  onClick={() => setTarget(folder)}
                  className={cn(
                    'flex min-h-10 min-w-0 items-center gap-2 rounded-[10px] px-3 py-2 text-left transition-colors duration-150 outline-none hover:bg-foreground/5 focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50',
                    target === folder &&
                      'bg-primary/10 text-foreground ring-1 ring-primary/40 hover:bg-primary/12',
                  )}
                >
                  <FolderIcon
                    className={cn(
                      'size-4 shrink-0',
                      target === folder ? 'text-primary' : 'text-muted-foreground',
                    )}
                  />
                  <span className="min-w-0 flex-1 truncate">{folder || 'All files'}</span>
                  {here && (
                    <span className="type-caption shrink-0 text-muted-foreground">Here now</span>
                  )}
                </button>
              )
            })}
        </div>
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
        <DialogFooter>
          <DialogClose render={<Button variant="outline" disabled={pending} />}>Cancel</DialogClose>
          <Button onClick={move} disabled={pending || target === null}>
            {pending ? <Spinner /> : <MoveIcon />} Move here
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function DeleteDialog({
  node,
  open,
  onOpenChange,
  afterDelete,
}: DialogProps & { afterDelete?: string }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const isFolder = node.kind === 'folder'

  const remove = () =>
    startTransition(async () => {
      try {
        const result = await deleteAction([node.path])
        if (!result.ok) {
          toast.error(result.error)
          return
        }
        toast.success(isFolder ? 'Folder deleted.' : 'File deleted.')
        onOpenChange(false)
        if (afterDelete) router.replace(afterDelete)
        router.refresh()
      } catch {
        toast.error('Could not reach the server. Try again.')
      }
    })

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {isFolder ? 'Delete this folder?' : 'Delete this file?'}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {isFolder
              ? `“${node.name}” and everything in it are deleted. This cannot be undone.`
              : `“${node.name}” is deleted. This cannot be undone.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
          <Button variant="destructive" onClick={remove} disabled={pending}>
            {pending ? <Spinner /> : <Trash2Icon />} Delete
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
