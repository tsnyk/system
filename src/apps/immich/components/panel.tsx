import type React from 'react'

import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { cn } from '@/lib/utils'

import { userPictureSrc } from '../href'
import type { ImmichUser } from '../types'

/** The solid card behind lists and groups of settings. */
export const panelClass =
  'min-w-0 rounded-[18px] bg-card ring-1 ring-foreground/8 dark:ring-foreground/10'

/** A list of rows in one card, with a line between them. */
export function Rows({ className, ...props }: React.ComponentProps<'ul'>) {
  return <ul className={cn(panelClass, 'divide-y overflow-hidden', className)} {...props} />
}

/** Picture or symbol, text, and what can be done; the buttons go below the text on narrow screens. */
export function Row({
  media,
  title,
  meta,
  children,
  actions,
}: {
  media?: React.ReactNode
  title: React.ReactNode
  meta?: React.ReactNode
  children?: React.ReactNode
  actions?: React.ReactNode
}) {
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 p-4 sm:px-5">
      {media}
      <div className="grid min-w-40 flex-1 gap-0.5">
        <div className="min-w-0 font-medium break-words">{title}</div>
        {meta && <div className="min-w-0 text-sm break-words text-muted-foreground">{meta}</div>}
        {children}
      </div>
      {actions && <div className="ml-auto flex flex-wrap items-center gap-2">{actions}</div>}
    </li>
  )
}

export const userName = (user: Pick<ImmichUser, 'name' | 'email'>) =>
  user.name?.trim() || user.email

export function UserAvatar({ user }: { user: ImmichUser }) {
  return (
    <Avatar size="lg">
      {user.profileImagePath && (
        <AvatarImage src={userPictureSrc(user.id, user.profileChangedAt)} alt="" />
      )}
      <AvatarFallback>{userName(user).charAt(0).toUpperCase()}</AvatarFallback>
    </Avatar>
  )
}

export function UserRow({
  user,
  ...props
}: { user: ImmichUser } & Pick<Parameters<typeof Row>[0], 'actions' | 'children'>) {
  return (
    <Row
      media={<UserAvatar user={user} />}
      title={userName(user)}
      meta={user.name?.trim() ? user.email : undefined}
      {...props}
    />
  )
}
