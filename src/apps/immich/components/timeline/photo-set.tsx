'use client'

import type { ReactNode } from 'react'

import { useCollection } from '../collection'
import { JustifiedRows, useWidth, type GridAsset } from './photo-grid'

/** A fixed set of photos (a folder, a tag, a place on the map) with everything that can be done to them. */
export function PhotoSet({ items, empty }: { items: GridAsset[]; empty?: ReactNode }) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const collection = useCollection('search', items)
  return (
    <>
      <div ref={ref} className="min-w-0">
        {collection.visible.length === 0
          ? empty
          : width > 0 && (
              <JustifiedRows
                items={collection.visible}
                width={width}
                handlers={collection.handlers}
              />
            )}
      </div>
      {collection.tools}
    </>
  )
}
