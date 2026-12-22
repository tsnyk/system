import { FileIcon, FileTextIcon, FolderIcon, ImageIcon, PlayIcon } from '@/components/icons'
import { formatBytes } from '@/lib/format'
import { cn } from '@/lib/utils'

import { previewKind } from '../mime'
import { rawHref } from '../paths'
import type { FileNode } from '../types'

/** Pictures smaller than this are shown as their own thumbnail. */
const THUMBNAIL_MAX_BYTES = 8 * 1024 * 1024

export function NodeIcon({ node, className }: { node: FileNode; className?: string }) {
  if (node.kind === 'folder') return <FolderIcon className={className} />
  const kind = previewKind(node.name, node.mime ?? '')
  if (kind === 'image') return <ImageIcon className={className} />
  if (kind === 'audio' || kind === 'video') return <PlayIcon className={className} />
  if (kind === 'text' || kind === 'pdf') return <FileTextIcon className={className} />
  return <FileIcon className={className} />
}

/** The square at the top of a card: a thumbnail for pictures, a large icon otherwise. */
export function NodeThumb({ node, className }: { node: FileNode; className?: string }) {
  const thumbnail =
    node.kind === 'file' &&
    previewKind(node.name, node.mime ?? '') === 'image' &&
    (node.size ?? Infinity) <= THUMBNAIL_MAX_BYTES
  return (
    <div
      className={cn(
        'relative grid aspect-[4/3] place-items-center overflow-hidden rounded-[10px] bg-muted text-muted-foreground',
        className,
      )}
    >
      {thumbnail ? (
        // eslint-disable-next-line @next/next/no-img-element -- private files, served by our own route
        <img
          src={rawHref(node.path)}
          alt=""
          loading="lazy"
          decoding="async"
          className="absolute inset-0 size-full object-cover"
        />
      ) : (
        <NodeIcon node={node} className={cn('size-10', node.kind === 'folder' && 'text-primary')} />
      )}
    </div>
  )
}

/** "3 items" for folders, "1.2 MB" for files. */
export function nodeSummary(node: FileNode): string {
  if (node.kind === 'folder') {
    const count = node.childCount ?? 0
    return count === 0 ? 'Empty' : `${count} ${count === 1 ? 'item' : 'items'}`
  }
  return formatBytes(node.size ?? 0)
}
