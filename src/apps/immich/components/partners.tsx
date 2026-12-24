'use client'

import Link from 'next/link'
import { useState } from 'react'

import { ImagesIcon, UserPlusIcon } from '@/components/icons'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Switch } from '@/components/ui/switch'

import { addPartnerAction, removePartnerAction, showPartnerAction } from '../actions/partners'
import { IMMICH_PATH } from '../href'
import type { Partner } from '../server/partners'
import type { ImmichUser } from '../types'
import { Confirm } from './confirm'
import { Rows, UserRow, userName } from './panel'
import { useAct } from './use-act'

/** People who share their photos with you. */
export function PartnersWithYou({ partners }: { partners: Partner[] }) {
  const [pending, act] = useAct()
  return (
    <Rows>
      {partners.map((partner) => (
        <UserRow
          key={partner.id}
          user={partner}
          actions={
            <>
              <label className="flex min-h-10 cursor-pointer items-center gap-2 text-sm">
                <Switch
                  checked={partner.inTimeline ?? false}
                  disabled={pending}
                  onCheckedChange={(on) => act(() => showPartnerAction(partner.id, on))}
                />
                In your timeline
              </label>
              <Button
                variant="outline"
                nativeButton={false}
                render={<Link href={`${IMMICH_PATH}/sharing/${partner.id}`} />}
              >
                <ImagesIcon /> Photos
              </Button>
            </>
          }
        />
      ))}
    </Rows>
  )
}

/** People who see your photos. */
export function YourPartners({ partners }: { partners: Partner[] }) {
  const [pending, act] = useAct()
  const [removing, setRemoving] = useState<Partner | null>(null)
  return (
    <>
      <Rows>
        {partners.map((partner) => (
          <UserRow
            key={partner.id}
            user={partner}
            actions={
              <Button variant="outline" disabled={pending} onClick={() => setRemoving(partner)}>
                Stop sharing
              </Button>
            }
          />
        ))}
      </Rows>
      <Confirm
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title="Stop sharing your photos?"
        description={`${removing ? userName(removing) : ''} will not see your timeline any more. Shared albums stay.`}
        action="Stop sharing"
        onConfirm={() =>
          removing && act(() => removePartnerAction(removing.id), 'No longer shared')
        }
      />
    </>
  )
}

export function AddPartner({ users }: { users: ImmichUser[] }) {
  const [open, setOpen] = useState(false)
  const [pending, act] = useAct()
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <UserPlusIcon /> Add partner
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add a partner</DialogTitle>
            <DialogDescription>
              They see every photo in your timeline, with its place. Not what is archived, locked or
              in the trash.
            </DialogDescription>
          </DialogHeader>
          {users.length === 0 ? (
            <p className="text-muted-foreground">
              There is nobody else on this server, or everyone is a partner already.
            </p>
          ) : (
            <Rows className="max-h-[50dvh] overflow-y-auto">
              {users.map((user) => (
                <UserRow
                  key={user.id}
                  user={user}
                  actions={
                    <Button
                      variant="outline"
                      disabled={pending}
                      onClick={() =>
                        act(
                          () => addPartnerAction(user.id),
                          `${userName(user)} can see your photos now`,
                          () => setOpen(false),
                        )
                      }
                    >
                      Add
                    </Button>
                  }
                />
              ))}
            </Rows>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
