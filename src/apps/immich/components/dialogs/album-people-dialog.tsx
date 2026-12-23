'use client'

import { useState } from 'react'

import { LinkIcon, PlusIcon, XIcon } from '@/components/icons'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

import {
  addAlbumUsersAction,
  removeAlbumUserAction,
  setAlbumRoleAction,
} from '../../actions/albums'
import type { Album, ImmichUser } from '../../types'
import { UserAvatar, userName } from '../panel'
import { useAct } from '../use-act'

const ROLES = [
  { value: 'viewer', label: 'Can look' },
  { value: 'editor', label: 'Can add photos' },
]

/** Who of this server sees the album, and who may add photos. */
export function AlbumPeopleDialog({
  open,
  onOpenChange,
  album,
  users,
  onLink,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  album: Album
  users: ImmichUser[]
  onLink: () => void
}) {
  const [pending, act] = useAct()
  const [role, setRole] = useState('editor')
  const members = album.albumUsers.filter((member) => member.role !== 'owner')
  const others = users.filter(
    (user) => !album.albumUsers.some((member) => member.user.id === user.id),
  )
  const roleSelect = (value: string, label: string, onChange: (value: string) => void) => (
    <Select items={ROLES} value={value} onValueChange={(next) => next && onChange(next)}>
      <SelectTrigger aria-label={label} disabled={pending} className="shrink-0">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {ROLES.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Share the album</DialogTitle>
          <DialogDescription>
            With people who have an account on this Immich, or with a link for anyone.
          </DialogDescription>
        </DialogHeader>
        <div className="-mx-1 grid max-h-[50dvh] min-w-0 gap-4 overflow-y-auto overscroll-contain px-1">
          {members.length > 0 && (
            <ul className="grid gap-3">
              {members.map(({ user, role: current }) => (
                <li key={user.id} className="flex flex-wrap items-center gap-2">
                  <UserAvatar user={user} />
                  <span className="min-w-24 flex-1 truncate font-medium">{userName(user)}</span>
                  {roleSelect(current, `What ${userName(user)} may do`, (next) =>
                    act(
                      () => setAlbumRoleAction({ id: album.id, userId: user.id, role: next }),
                      'Changed',
                    ),
                  )}
                  <Button
                    variant="ghost"
                    size="icon"
                    disabled={pending}
                    aria-label={`Remove ${userName(user)}`}
                    onClick={() =>
                      act(
                        () => removeAlbumUserAction({ id: album.id, userId: user.id }),
                        `${userName(user)} no longer sees the album`,
                      )
                    }
                  >
                    <XIcon />
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {others.length > 0 ? (
            <section className="grid gap-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-medium">Add people</h3>
                {roleSelect(role, 'What new people may do', setRole)}
              </div>
              <ul className="grid gap-3">
                {others.map((user) => (
                  <li key={user.id} className="flex items-center gap-3">
                    <UserAvatar user={user} />
                    <span className="min-w-0 flex-1 truncate">{userName(user)}</span>
                    <Button
                      variant="outline"
                      disabled={pending}
                      aria-label={`Add ${userName(user)}`}
                      onClick={() =>
                        act(
                          () =>
                            addAlbumUsersAction({
                              id: album.id,
                              users: [{ userId: user.id, role }],
                            }),
                          `${userName(user)} sees the album now`,
                        )
                      }
                    >
                      <PlusIcon /> Add
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          ) : (
            <p className="text-muted-foreground">
              {members.length
                ? 'Everyone here is in the album.'
                : 'Nobody else has an account here.'}
            </p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onLink}>
            <LinkIcon /> Share with a link
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
