'use client'

import { SearchIcon } from '@/components/icons'
import { EmptyState } from '@/components/shell/page'

import type { FileNode } from '../types'
import { LayoutToggle, useLayout } from './folder-browser'
import { NodeGrid, NodeTable } from './node-list'

export function SearchResults({ query, results }: { query: string; results: FileNode[] }) {
  const [layout] = useLayout()
  if (!query) return null
  if (results.length === 0) {
    return (
      <EmptyState
        icon={<SearchIcon />}
        title="Nothing found"
        description="Every word has to be part of the name. Try fewer or shorter words."
      />
    )
  }
  return (
    <div className="grid gap-4">
      <div className="flex justify-end">
        <LayoutToggle />
      </div>
      {layout === 'list' ? (
        <NodeTable nodes={results} showLocation />
      ) : (
        <NodeGrid nodes={results} showLocation />
      )}
    </div>
  )
}
