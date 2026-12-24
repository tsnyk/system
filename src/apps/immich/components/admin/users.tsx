'use client'

import { useId, useState } from 'react'

import { PenSquareIcon, PlusIcon, RotateCcwIcon, Trash2Icon } from '@/components/icons'
import { Badge } from '@/components/reui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'

import {
  createUserAction,
  deleteUserAction,
  restoreUserAction,
  updateUserAction,
} from '../../actions/admin'
import type { AdminUser } from '../../server/admin'
import { formatBytes, formatCount } from '../../format'
import { Confirm } from '../confirm'
import { Rows, userName, UserRow } from '../panel'
import { useAct } from '../use-act'

const GB = 1024 ** 3

export function NewUser() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <PlusIcon /> New user
      </Button>
      <UserDialog open={open} onOpenChange={setOpen} />
    </>
  )
}

export function UserList({
  users,
  ownId,
  deleteDays,
}: {
  users: AdminUser[]
  ownId: string | null
  deleteDays: number | null
}) {
  return (
    <Rows>
      {users.map((user) => (
        <UserEntry key={user.id} user={user} own={user.id === ownId} deleteDays={deleteDays} />
      ))}
    </Rows>
  )
}

function UserEntry({
  user,
  own,
  deleteDays,
}: {
  user: AdminUser
  own: boolean
  deleteDays: number | null
}) {
  const [editing, setEditing] = useState(false)
  const [asking, setAsking] = useState<'delete' | 'now' | null>(null)
  const [pending, act] = useAct()
  const name = userName(user)
  const deleted = user.deletedAt !== null
  const removing = user.status === 'removing'
  return (
    <UserRow
      user={user}
      actions={
        removing ? null : deleted ? (
          <>
            <Button
              variant="outline"
              disabled={pending}
              onClick={() => act(() => restoreUserAction(user.id), `${name} is back`)}
            >
              <RotateCcwIcon /> Restore
            </Button>
            <Button variant="ghost" disabled={pending} onClick={() => setAsking('now')}>
              Delete now
            </Button>
          </>
        ) : (
          <>
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Edit ${name}`}
              onClick={() => setEditing(true)}
            >
              <PenSquareIcon />
            </Button>
            {!own && (
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Delete ${name}`}
                disabled={pending}
                onClick={() => setAsking('delete')}
              >
                <Trash2Icon />
              </Button>
            )}
          </>
        )
      }
    >
      <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        {own && <Badge>This system</Badge>}
        {user.isAdmin && <Badge variant="outline">Administrator</Badge>}
        {removing ? (
          <Badge variant="destructive">Being deleted</Badge>
        ) : (
          deleted && <Badge variant="destructive">Deleted</Badge>
        )}
        <span>
          {formatBytes(user.quotaUsageInBytes ?? 0)}
          {user.quotaSizeInBytes !== null && ` of ${formatBytes(user.quotaSizeInBytes)}`} used
        </span>
      </div>
      <UserDialog open={editing} onOpenChange={setEditing} user={user} own={own} />
      <Confirm
        open={asking !== null}
        onOpenChange={(open) => !open && setAsking(null)}
        title={asking === 'now' ? `Delete ${name} for good now?` : `Delete ${name}?`}
        description={
          asking === 'now'
            ? 'The account and all its photos, videos and albums are removed from Immich and its disk. This cannot be undone.'
            : `The account is closed at once. ${
                deleteDays === null ? 'Later' : `After ${formatCount(deleteDays, 'day')}`
              } all its photos, videos and albums are removed from the disk. Until then you can restore it here.`
        }
        action={asking === 'now' ? 'Delete everything' : 'Delete user'}
        onConfirm={() =>
          act(
            () => deleteUserAction({ id: user.id, force: asking === 'now' }),
            asking === 'now' ? 'Being deleted' : `${name} is deleted`,
          )
        }
      />
    </UserRow>
  )
}

function UserDialog({
  open,
  onOpenChange,
  user,
  own = false,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  user?: AdminUser
  own?: boolean
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{user ? 'Edit user' : 'New user'}</DialogTitle>
          <DialogDescription>
            {user
              ? 'Changes apply at once.'
              : 'They sign in to Immich with this email address and password.'}
          </DialogDescription>
        </DialogHeader>
        <UserForm user={user} own={own} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

function UserForm({ user, own, onDone }: { user?: AdminUser; own: boolean; onDone: () => void }) {
  const id = useId()
  const [pending, act] = useAct()
  const [values, setValues] = useState({
    name: user?.name ?? '',
    email: user?.email ?? '',
    password: '',
    quota: user?.quotaSizeInBytes != null ? String(+(user.quotaSizeInBytes / GB).toFixed(2)) : '',
    storageLabel: user?.storageLabel ?? '',
    isAdmin: user?.isAdmin ?? false,
    shouldChangePassword: user?.shouldChangePassword ?? true,
  })
  const set = (change: Partial<typeof values>) => setValues((now) => ({ ...now, ...change }))
  const input = {
    name: values.name,
    email: values.email,
    ...(values.password && { password: values.password }),
    quotaSizeInBytes: values.quota.trim() === '' ? null : Math.round(Number(values.quota) * GB),
    storageLabel: values.storageLabel,
    isAdmin: values.isAdmin,
    shouldChangePassword: values.shouldChangePassword,
  }
  return (
    <form
      className="grid min-w-0 gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        event.stopPropagation()
        act(
          () => (user ? updateUserAction({ id: user.id, ...input }) : createUserAction(input)),
          user ? 'User saved' : 'User created',
          onDone,
        )
      }}
    >
      <TextField
        label="Name"
        value={values.name}
        required
        onChange={(name) => set({ name })}
        autoComplete="off"
      />
      <TextField
        label="Email"
        type="email"
        value={values.email}
        required
        onChange={(email) => set({ email })}
        autoComplete="off"
      />
      <TextField
        label={user ? 'New password' : 'Password'}
        type="password"
        value={values.password}
        required={!user}
        minLength={8}
        help={user ? 'Leave it empty to keep the old one.' : '8 characters or more.'}
        onChange={(password) => set({ password })}
        autoComplete="new-password"
      />
      <TextField
        label="Space in GB"
        type="number"
        min={0}
        step="any"
        inputMode="decimal"
        value={values.quota}
        help="Empty for no limit."
        onChange={(quota) => set({ quota })}
      />
      <TextField
        label="Folder name"
        value={values.storageLabel}
        maxLength={100}
        help="Used instead of the id when Immich sorts files into folders."
        onChange={(storageLabel) => set({ storageLabel })}
        autoComplete="off"
      />
      {[
        {
          key: 'shouldChangePassword' as const,
          label: 'Must change the password at the next sign-in',
          disabled: false,
        },
        { key: 'isAdmin' as const, label: 'Administrator', disabled: own },
      ].map(({ key, label, disabled }) => (
        <div key={key} className="flex min-h-10 items-center justify-between gap-3">
          <Label htmlFor={`${id}-${key}`}>{label}</Label>
          <Switch
            id={`${id}-${key}`}
            checked={values[key]}
            disabled={disabled}
            onCheckedChange={(on) => set({ [key]: on })}
          />
        </div>
      ))}
      <DialogFooter>
        <Button type="submit" disabled={pending}>
          {pending ? 'Saving…' : user ? 'Save' : 'Create user'}
        </Button>
      </DialogFooter>
    </form>
  )
}

export function TextField({
  label,
  help,
  onChange,
  ...props
}: { label: string; help?: string; onChange: (value: string) => void } & Omit<
  React.ComponentProps<typeof Input>,
  'onChange' | 'id'
>) {
  const id = useId()
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        aria-describedby={help ? `${id}-help` : undefined}
        onChange={(event) => onChange(event.target.value)}
        {...props}
      />
      {help && (
        <p id={`${id}-help`} className="text-sm text-muted-foreground">
          {help}
        </p>
      )}
    </div>
  )
}
