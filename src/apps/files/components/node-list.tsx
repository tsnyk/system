'use client'

import Link from 'next/link'

import { CardGrid } from '@/components/shell/page'
import { LocalTime } from '@/components/local-time'

import { browseHref, parentPath, viewHref } from '../paths'
import type { FileNode } from '../types'
import { NodeMenu } from './node-actions'
import { NodeIcon, NodeThumb, nodeSummary } from './node-visual'

const hrefOf = (node: FileNode) =>
  node.kind === 'folder' ? browseHref(node.path) : viewHref(node.path)

/** Where a search result is: its folder, or "All files". */
const locationOf = (node: FileNode) => parentPath(node.path) || 'All files'

/** Folders and files as a card grid: a thumbnail or icon, the name, and a short summary. */
export function NodeGrid({
  nodes,
  showLocation = false,
}: {
  nodes: FileNode[]
  showLocation?: boolean
}) {
  return (
    <CardGrid min="xs" list className="sm:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))]">
      {nodes.map((node) => (
        <li
          key={node.path}
          className="group/card relative min-w-0 rounded-2xl bg-card p-2 ring-1 ring-foreground/8 transition-colors duration-150 has-[a:hover]:bg-[color-mix(in_oklch,var(--card),var(--foreground)_4%)] dark:ring-foreground/10"
        >
          <Link
            href={hrefOf(node)}
            className="grid gap-2 rounded-[10px] outline-none focus-visible:ring-3 focus-visible:ring-ring/60"
          >
            <NodeThumb node={node} />
            <span className="grid min-w-0 gap-0.5 px-2 pb-2">
              <span className="type-card-title truncate pr-8" title={node.name}>
                {node.name}
              </span>
              <span className="type-caption truncate pr-8 text-muted-foreground">
                {showLocation ? locationOf(node) : nodeSummary(node)}
              </span>
            </span>
          </Link>
          <NodeMenu
            node={node}
            className="absolute right-3 bottom-3 bg-card/80 text-muted-foreground hover:text-foreground"
          />
        </li>
      ))}
    </CardGrid>
  )
}

/** The same as rows in one solid card: name, size and last change, for long folders. */
export function NodeTable({
  nodes,
  showLocation = false,
}: {
  nodes: FileNode[]
  showLocation?: boolean
}) {
  return (
    <div className="overflow-hidden rounded-2xl bg-card ring-1 ring-foreground/8 dark:ring-foreground/10">
      <div
        aria-hidden="true"
        className="type-caption hidden grid-cols-[minmax(0,1fr)_6rem_9rem_2.5rem] items-center gap-4 border-b px-4 py-2.5 text-muted-foreground sm:grid"
      >
        <span>{showLocation ? 'Name and folder' : 'Name'}</span>
        <span className="text-right">Size</span>
        <span>Changed</span>
        <span />
      </div>
      <ul className="divide-y">
        {nodes.map((node) => (
          <li
            key={node.path}
            className="relative grid grid-cols-[minmax(0,1fr)_2.5rem] items-center gap-4 px-4 py-2 transition-colors duration-150 has-[a:hover]:bg-foreground/4 sm:grid-cols-[minmax(0,1fr)_6rem_9rem_2.5rem]"
          >
            <Link
              href={hrefOf(node)}
              className="flex min-h-10 min-w-0 items-center gap-3 rounded-[10px] outline-none after:absolute after:inset-0 focus-visible:ring-3 focus-visible:ring-ring/60"
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-muted text-muted-foreground">
                <NodeIcon
                  node={node}
                  className={node.kind === 'folder' ? 'size-5 text-primary' : 'size-5'}
                />
              </span>
              <span className="grid min-w-0">
                <span className="truncate font-medium" title={node.name}>
                  {node.name}
                </span>
                <span className="type-caption truncate text-muted-foreground sm:hidden">
                  {showLocation ? locationOf(node) : nodeSummary(node)}
                </span>
                {showLocation && (
                  <span className="type-caption hidden truncate text-muted-foreground sm:block">
                    {locationOf(node)}
                  </span>
                )}
              </span>
            </Link>
            <span className="hidden text-right text-muted-foreground tabular-nums sm:block">
              {nodeSummary(node)}
            </span>
            <LocalTime
              value={node.updatedAt}
              className="hidden truncate text-muted-foreground sm:block"
            />
            <NodeMenu node={node} className="relative z-10 justify-self-end" />
          </li>
        ))}
      </ul>
    </div>
  )
}
