'use client'

import { useId, useState } from 'react'
import { toast } from 'sonner'

import { PenSquareIcon, PlusIcon, RefreshCwIcon, Trash2Icon } from '@/components/icons'
import { LocalTime } from '@/components/local-time'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'

import { deleteLibraryAction, saveLibraryAction, scanLibraryAction } from '../../actions/admin'
import type { Library } from '../../server/admin'
import { formatCount } from '../../format'
import { TextField } from './users'
import { Confirm } from '../confirm'
import { Row, Rows } from '../panel'
import { useAct } from '../use-act'

type Owner = { id: string; name: string }

export const toLines = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)

export function NewLibrary({ owners }: { owners: Owner[] }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button disabled={owners.length === 0} onClick={() => setOpen(true)}>
        <PlusIcon /> New library
      </Button>
      <LibraryDialog open={open} onOpenChange={setOpen} owners={owners} />
    </>
  )
}

export function LibraryList({ libraries, owners }: { libraries: Library[]; owners: Owner[] }) {
  return (
    <Rows>
      {libraries.map((library) => (
        <LibraryEntry key={library.id} library={library} owners={owners} />
      ))}
    </Rows>
  )
}

function LibraryEntry({ library, owners }: { library: Library; owners: Owner[] }) {
  const [editing, setEditing] = useState(false)
  const [asking, setAsking] = useState(false)
  const [pending, act] = useAct()
  const owner = owners.find(({ id }) => id === library.ownerId)?.name
  return (
    <Row
      title={library.name}
      meta={[formatCount(library.assetCount, 'photo'), owner && `for ${owner}`]
        .filter(Boolean)
        .join(' ')}
      actions={
        <>
          <Button
            variant="outline"
            disabled={pending}
            onClick={() => act(() => scanLibraryAction(library.id), 'Scan started')}
          >
            <RefreshCwIcon /> Scan
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Edit ${library.name}`}
            onClick={() => setEditing(true)}
          >
            <PenSquareIcon />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Delete ${library.name}`}
            disabled={pending}
            onClick={() => setAsking(true)}
          >
            <Trash2Icon />
          </Button>
        </>
      }
    >
      <p className="font-mono text-xs break-all text-muted-foreground">
        {library.importPaths.join(', ') || 'No folders yet'}
      </p>
      <p className="text-sm text-muted-foreground">
        {library.refreshedAt ? (
          <>
            Scanned <LocalTime value={library.refreshedAt} />
          </>
        ) : (
          'Not scanned yet'
        )}
      </p>
      <LibraryDialog open={editing} onOpenChange={setEditing} library={library} owners={owners} />
      <Confirm
        open={asking}
        onOpenChange={setAsking}
        title={`Delete the library “${library.name}”?`}
        description={`Its ${formatCount(library.assetCount, 'photo')} leave Immich, with their albums, favorites, tags and faces. The files in the folders stay.`}
        action="Delete library"
        onConfirm={() => act(() => deleteLibraryAction(library.id), 'Library deleted')}
      />
    </Row>
  )
}

function LibraryDialog({
  open,
  onOpenChange,
  library,
  owners,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  library?: Library
  owners: Owner[]
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{library ? 'Edit library' : 'New library'}</DialogTitle>
          <DialogDescription>
            Folders are written as the Immich container sees them.
          </DialogDescription>
        </DialogHeader>
        <LibraryForm library={library} owners={owners} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

function LibraryForm({
  library,
  owners,
  onDone,
}: {
  library?: Library
  owners: Owner[]
  onDone: () => void
}) {
  const id = useId()
  const [pending, act] = useAct()
  const [name, setName] = useState(library?.name ?? '')
  const [ownerId, setOwnerId] = useState(owners[0]?.id ?? '')
  const [paths, setPaths] = useState(library?.importPaths.join('\n') ?? '')
  const [skip, setSkip] = useState(
    library?.exclusionPatterns.join('\n') ?? '**/@eaDir/**\n**/._*\n**/#recycle/**',
  )
  return (
    <form
      className="grid min-w-0 gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        event.stopPropagation()
        act(async () => {
          const saved = await saveLibraryAction({
            ...(library ? { id: library.id } : { ownerId }),
            name,
            importPaths: toLines(paths),
            exclusionPatterns: toLines(skip),
          })
          if (saved.ok) {
            if (saved.data.warning) toast.warning(`Saved, but: ${saved.data.warning}`)
            else toast.success('Library saved. Press Scan to look for photos.')
            onDone()
          }
          return saved
        })
      }}
    >
      <TextField label="Name" value={name} required maxLength={200} onChange={setName} />
      {!library && (
        <div className="grid gap-2">
          <Label htmlFor={`${id}-owner`}>Whose photos are they?</Label>
          <Select
            items={owners.map((owner) => ({ value: owner.id, label: owner.name }))}
            value={ownerId}
            onValueChange={(value) => value && setOwnerId(value)}
          >
            <SelectTrigger id={`${id}-owner`} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {owners.map((owner) => (
                <SelectItem key={owner.id} value={owner.id}>
                  {owner.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-sm text-muted-foreground">This cannot be changed later.</p>
        </div>
      )}
      <Lines
        label="Folders, one per line"
        placeholder="/mnt/photos"
        value={paths}
        onChange={setPaths}
      />
      <Lines label="Leave out, one pattern per line" value={skip} onChange={setSkip} />
      <DialogFooter>
        <Button type="submit" disabled={pending || !name.trim()}>
          {pending ? 'Saving…' : 'Save'}
        </Button>
      </DialogFooter>
    </form>
  )
}

function Lines({
  label,
  value,
  placeholder,
  onChange,
}: {
  label: string
  value: string
  placeholder?: string
  onChange: (value: string) => void
}) {
  const id = useId()
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Textarea
        id={id}
        rows={3}
        spellCheck={false}
        className="font-mono text-sm"
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  )
}
