'use client'

import Link from 'next/link'

import {
  AlertTriangleIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  InfoIcon,
  Trash2Icon,
} from '@/components/icons'
import { LocalTime } from '@/components/local-time'
import { Badge } from '@/components/reui/badge'
import { Button } from '@/components/ui/button'

import { deleteNotificationsAction, markNotificationsAction } from '../actions/library'
import { albumHref } from '../href'
import type { Notification } from '../server/library'
import { Row, Rows } from './panel'
import { useAct } from './use-act'

const LEVELS = {
  success: { icon: CircleCheckIcon, className: 'text-success' },
  info: { icon: InfoIcon, className: 'text-primary' },
  warning: { icon: AlertTriangleIcon, className: 'text-warning' },
  error: { icon: CircleAlertIcon, className: 'text-destructive' },
}

export function Notifications({ items }: { items: Notification[] }) {
  const [pending, act] = useAct()
  const unread = items.filter((item) => !item.readAt)
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted-foreground">{unread.length} unread</p>
        <div className="flex flex-wrap gap-2">
          {unread.length > 0 && (
            <Button
              variant="outline"
              disabled={pending}
              onClick={() =>
                act(() =>
                  markNotificationsAction(
                    unread.map(({ id }) => id),
                    true,
                  ),
                )
              }
            >
              Mark all as read
            </Button>
          )}
        </div>
      </div>
      <Rows>
        {items.map((item) => {
          const { icon: Icon, className } = LEVELS[item.level] ?? LEVELS.info
          return (
            <Row
              key={item.id}
              media={<Icon className={`size-5 shrink-0 ${className}`} />}
              title={
                <span className="flex flex-wrap items-center gap-2">
                  {item.data?.albumId ? (
                    <Link href={albumHref(item.data.albumId)} className="hover:underline">
                      {item.title}
                    </Link>
                  ) : (
                    item.title
                  )}
                  {!item.readAt && <Badge>New</Badge>}
                </span>
              }
              meta={
                <>
                  {item.description && <span className="block">{item.description}</span>}
                  <LocalTime value={item.createdAt} />
                </>
              }
              actions={
                <>
                  <Button
                    variant="ghost"
                    disabled={pending}
                    onClick={() => act(() => markNotificationsAction([item.id], !item.readAt))}
                  >
                    {item.readAt ? 'Mark as unread' : 'Mark as read'}
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Delete “${item.title}”`}
                    disabled={pending}
                    onClick={() => act(() => deleteNotificationsAction([item.id]), 'Deleted')}
                  >
                    <Trash2Icon />
                  </Button>
                </>
              }
            />
          )
        })}
      </Rows>
    </>
  )
}
