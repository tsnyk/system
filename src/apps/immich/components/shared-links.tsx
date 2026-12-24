'use client'

import Link from 'next/link'
import { useState } from 'react'
import { toast } from 'sonner'

import {
  CopyIcon,
  LayersIcon,
  LinkIcon,
  MoreHorizontalIcon,
  PencilIcon,
  Trash2Icon,
} from '@/components/icons'
import { LocalTime } from '@/components/local-time'
import { Badge } from '@/components/reui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

import { deleteLinkAction } from '../actions/shared-links'
import { formatCount } from '../format'
import { albumHref, thumbnailSrc } from '../href'
import type { SharedLinkView } from '../server/shared-links'
import { Confirm } from './confirm'
import { Row, Rows } from './panel'
import { EditLinkDialog } from './share-dialog'
import { useAct } from './use-act'

export type LinkEntry = SharedLinkView & { expired: boolean }

const titleOf = (link: SharedLinkView) =>
  link.title || link.description || formatCount(link.count, 'item')

export function SharedLinkList({ links }: { links: LinkEntry[] }) {
  const [editing, setEditing] = useState<SharedLinkView | null>(null)
  const [deleting, setDeleting] = useState<SharedLinkView | null>(null)
  const [pending, act] = useAct()

  const copy = async (link: SharedLinkView) => {
    try {
      await navigator.clipboard.writeText(link.address)
      if (link.complete) toast.success('Link copied')
      else toast.info('Copied the end of the link. Put the address of your Immich in front.')
    } catch {
      toast.error('The browser did not allow copying. Open “Edit” and select the text instead.')
    }
  }

  return (
    <>
      <Rows aria-busy={pending}>
        {links.map((link) => (
          <Row
            key={link.id}
            media={
              <span className="relative flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-[10px] bg-muted text-muted-foreground">
                {link.thumbnailId ? (
                  // eslint-disable-next-line @next/next/no-img-element -- our own proxy
                  <img
                    src={thumbnailSrc(link.thumbnailId)}
                    alt=""
                    loading="lazy"
                    className="size-full object-cover"
                  />
                ) : link.albumId ? (
                  <LayersIcon className="size-6" />
                ) : (
                  <LinkIcon className="size-6" />
                )}
              </span>
            }
            title={
              link.albumId ? (
                <Link
                  href={albumHref(link.albumId)}
                  className="rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring"
                >
                  {titleOf(link)}
                </Link>
              ) : (
                titleOf(link)
              )
            }
            meta={
              <>
                {[
                  link.albumId ? 'Album' : null,
                  link.title && link.description ? link.description : null,
                  formatCount(link.count, 'item'),
                ]
                  .filter(Boolean)
                  .join(' · ')}
                {' · '}
                {link.expiresAt ? (
                  <>
                    {link.expired ? 'ended' : 'ends'} <LocalTime value={link.expiresAt} />
                  </>
                ) : (
                  'does not end'
                )}
              </>
            }
            actions={
              <>
                <Button variant="outline" onClick={() => copy(link)} disabled={link.expired}>
                  <CopyIcon /> Copy
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={<Button variant="ghost" size="icon" aria-label="More" />}
                  >
                    <MoreHorizontalIcon />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onClick={() => setEditing(link)}>
                      <PencilIcon /> Edit
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem variant="destructive" onClick={() => setDeleting(link)}>
                      <Trash2Icon /> Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            }
          >
            <div className="mt-1 flex flex-wrap gap-1 empty:hidden">
              {link.expired && <Badge variant="destructive-light">Ended</Badge>}
              {link.hasPassword && <Badge variant="secondary">Password</Badge>}
              {link.allowUpload && <Badge variant="secondary">Upload</Badge>}
              {!link.allowDownload && <Badge variant="secondary">No download</Badge>}
              {!link.showMetadata && <Badge variant="secondary">No details</Badge>}
            </div>
          </Row>
        ))}
      </Rows>
      <EditLinkDialog link={editing} onClose={() => setEditing(null)} />
      <Confirm
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Delete this link?"
        description={`Nobody can open the link to “${deleting ? titleOf(deleting) : ''}” any more. The photos stay in Immich.`}
        action="Delete link"
        onConfirm={() => deleting && act(() => deleteLinkAction(deleting.id), 'Link deleted')}
      />
    </>
  )
}
