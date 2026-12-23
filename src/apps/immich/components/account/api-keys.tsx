'use client'

import { useId, useState } from 'react'
import { toast } from 'sonner'

import {
  CopyIcon,
  KeyRoundIcon,
  MoreHorizontalIcon,
  PencilIcon,
  PlusIcon,
  RefreshCwIcon,
  Trash2Icon,
} from '@/components/icons'
import { Badge } from '@/components/reui/badge'
import { PageSection } from '@/components/shell/page'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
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
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'

import {
  createApiKeyAction,
  deleteApiKeyAction,
  renameApiKeyAction,
  rotateApiKeyAction,
} from '../../actions/account'
import { shortDateLabel } from '../../format'
import { PERMISSIONS, subjectName } from '../../permissions'
import type { ApiKey } from '../../types'
import { menuClass } from '../collection'
import { Confirm } from '../confirm'
import { Row, Rows } from '../panel'
import { useAct } from '../use-act'

type Asking = { kind: 'rename' | 'rotate' | 'delete'; key: ApiKey }

export function ApiKeysSection({ keys, ownId }: { keys: ApiKey[]; ownId: string | null }) {
  const [pending, act] = useAct()
  const [creating, setCreating] = useState(false)
  const [asking, setAsking] = useState<Asking | null>(null)
  /** Only kept while its dialog is open. */
  const [secret, setSecret] = useState<string | null>(null)
  const close = () => setAsking(null)
  const showing = (kind: Asking['kind']) => ({
    open: asking?.kind === kind,
    onOpenChange: (open: boolean) => !open && close(),
  })

  const withSecret = (
    call: () => Promise<{ ok: true; data: { secret: string } } | { ok: false; error: string }>,
  ) =>
    act(async () => {
      const result = await call()
      if (result.ok) {
        setCreating(false)
        setSecret(result.data.secret)
      }
      return result
    })

  return (
    <PageSection
      title="API keys"
      description="For apps and scripts that use your Immich."
      actions={
        <Button variant="outline" onClick={() => setCreating(true)}>
          <PlusIcon /> New key
        </Button>
      }
    >
      <Rows>
        {keys.map((key) => (
          <Row
            key={key.id}
            media={<KeyRoundIcon className="size-5 shrink-0 text-muted-foreground" />}
            title={
              <span className="flex flex-wrap items-center gap-2">
                {key.name} {key.id === ownId && <Badge variant="secondary">These pages</Badge>}
              </span>
            }
            meta={[
              key.permissions.includes('all')
                ? 'May do everything'
                : `${key.permissions.length} permissions`,
              `made ${shortDateLabel(key.createdAt)}`,
            ].join(' · ')}
            actions={
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="icon"
                      disabled={pending}
                      aria-label={`More for ${key.name}`}
                    />
                  }
                >
                  <MoreHorizontalIcon />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className={menuClass}>
                  <DropdownMenuItem onClick={() => setAsking({ kind: 'rename', key })}>
                    <PencilIcon /> Rename
                  </DropdownMenuItem>
                  {/* Without its own key, nothing here would work any more. */}
                  {key.id !== ownId && ownId && (
                    <>
                      <DropdownMenuItem onClick={() => setAsking({ kind: 'rotate', key })}>
                        <RefreshCwIcon /> New secret
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        variant="destructive"
                        onClick={() => setAsking({ kind: 'delete', key })}
                      >
                        <Trash2Icon /> Delete
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            }
          />
        ))}
      </Rows>

      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New API key</DialogTitle>
            <DialogDescription>Give it only what the app needs.</DialogDescription>
          </DialogHeader>
          <NewKeyForm
            pending={pending}
            onCreate={(value) => withSecret(() => createApiKeyAction(value))}
          />
        </DialogContent>
      </Dialog>
      <Dialog open={secret !== null} onOpenChange={(open) => !open && setSecret(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Copy the key now</DialogTitle>
            <DialogDescription>
              It is shown this once. Whoever has it can use your Immich.
            </DialogDescription>
          </DialogHeader>
          <code className="rounded-lg bg-muted p-3 font-mono text-sm break-all select-all">
            {secret}
          </code>
          <DialogFooter>
            <Button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(secret ?? '')
                  toast.success('Copied')
                } catch {
                  toast.error('Could not copy. Select the key and copy it yourself.')
                }
              }}
            >
              <CopyIcon /> Copy
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog {...showing('rename')}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rename the key</DialogTitle>
            <DialogDescription>The key itself stays the same.</DialogDescription>
          </DialogHeader>
          {asking && (
            <NameForm
              initial={asking.key.name}
              pending={pending}
              onSave={(name) =>
                act(() => renameApiKeyAction({ id: asking.key.id, name }), 'Key renamed', close)
              }
            />
          )}
        </DialogContent>
      </Dialog>
      <Confirm
        {...showing('rotate')}
        title={`New secret for “${asking?.key.name ?? ''}”?`}
        description="The old secret stops working at once. Apps that use it need the new one."
        action="Make a new secret"
        onConfirm={() => asking && withSecret(() => rotateApiKeyAction(asking.key.id))}
      />
      <Confirm
        {...showing('delete')}
        title={`Delete the key “${asking?.key.name ?? ''}”?`}
        description="Apps that use it can no longer reach Immich. This cannot be undone."
        action="Delete key"
        onConfirm={() => asking && act(() => deleteApiKeyAction(asking.key.id), 'Key deleted')}
      />
    </PageSection>
  )
}

function NameForm({
  initial,
  pending,
  onSave,
}: {
  initial: string
  pending: boolean
  onSave: (name: string) => void
}) {
  const id = useId()
  const [name, setName] = useState(initial)
  return (
    <form
      className="grid gap-5"
      onSubmit={(event) => {
        event.preventDefault()
        onSave(name)
      }}
    >
      <Field>
        <FieldLabel htmlFor={id}>Name</FieldLabel>
        <Input
          id={id}
          required
          maxLength={200}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </Field>
      <DialogFooter>
        <Button type="submit" disabled={pending || !name.trim()}>
          {pending ? 'Saving…' : 'Save'}
        </Button>
      </DialogFooter>
    </form>
  )
}

function NewKeyForm({
  pending,
  onCreate,
}: {
  pending: boolean
  onCreate: (value: { name: string; permissions: string[] }) => void
}) {
  const id = useId()
  const [name, setName] = useState('')
  const [all, setAll] = useState(false)
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set())
  const set = (names: string[], on: boolean) =>
    setChosen((current) => {
      const next = new Set(current)
      for (const item of names) {
        if (on) next.add(item)
        else next.delete(item)
      }
      return next
    })
  return (
    <form
      className="grid min-w-0 gap-5"
      onSubmit={(event) => {
        event.preventDefault()
        onCreate({ name, permissions: all ? ['all'] : [...chosen] })
      }}
    >
      <Field>
        <FieldLabel htmlFor={id}>Name</FieldLabel>
        <Input
          id={id}
          required
          maxLength={200}
          placeholder="What it is for"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </Field>
      <label className="flex min-h-10 cursor-pointer items-center justify-between gap-4">
        <span className="font-medium">May do everything</span>
        <Switch checked={all} onCheckedChange={setAll} />
      </label>
      {!all && (
        <div className="grid max-h-[40dvh] gap-4 overflow-y-auto overscroll-contain pr-1">
          {PERMISSIONS.map(({ subject, permissions }) => {
            const on = permissions.filter((item) => chosen.has(item)).length
            return (
              <fieldset key={subject} className="grid gap-1">
                <legend className="sr-only">{subjectName(subject)}</legend>
                <label className="flex min-h-10 cursor-pointer items-center gap-3 font-medium">
                  <Checkbox
                    checked={on === permissions.length}
                    indeterminate={on > 0 && on < permissions.length}
                    onCheckedChange={(checked) => set(permissions, checked)}
                  />
                  {subjectName(subject)}
                </label>
                {permissions.length > 1 && (
                  <div className="flex flex-wrap gap-x-5 pl-7">
                    {permissions.map((permission) => (
                      <label
                        key={permission}
                        className="flex min-h-10 cursor-pointer items-center gap-2 text-sm"
                      >
                        <Checkbox
                          checked={chosen.has(permission)}
                          onCheckedChange={(checked) => set([permission], checked)}
                        />
                        {permission.slice(subject.length + 1)}
                      </label>
                    ))}
                  </div>
                )}
              </fieldset>
            )
          })}
        </div>
      )}
      <DialogFooter>
        <Button type="submit" disabled={pending || !name.trim() || (!all && chosen.size === 0)}>
          {pending ? 'Making…' : 'Make the key'}
        </Button>
      </DialogFooter>
    </form>
  )
}
