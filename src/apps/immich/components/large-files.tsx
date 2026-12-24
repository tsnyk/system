'use client'

import { useMemo } from 'react'

import { Checkbox } from '@/components/ui/checkbox'

import { formatBytes, formatDuration, localDateTimeLabel } from '../format'
import { thumbnailSrc } from '../href'
import type { Asset } from '../types'
import { useCollection } from './collection'
import { Row, Rows } from './panel'
import { assetToTile } from './timeline/photo-grid'

/** The largest files with their size. Chosen ones get the same bar as everywhere (trash, download, …). */
export function LargeFiles({ files }: { files: { asset: Asset; size: number }[] }) {
  const items = useMemo(() => files.map(({ asset }) => assetToTile(asset)), [files])
  const collection = useCollection('search', items)
  const shown = new Set(collection.visible.map((item) => item.id))
  return (
    <>
      <Rows>
        {files
          .filter(({ asset }) => shown.has(asset.id))
          .map(({ asset, size }) => (
            <Row
              key={asset.id}
              media={
                <button
                  type="button"
                  aria-label={`Open ${asset.originalFileName}`}
                  className="shrink-0 rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring"
                  onClick={() => collection.open(asset.id)}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- served with the session */}
                  <img
                    src={thumbnailSrc(asset.id, 'thumbnail', asset.thumbhash ?? undefined)}
                    alt=""
                    loading="lazy"
                    className="size-14 rounded-lg bg-muted object-cover"
                  />
                </button>
              }
              title={asset.originalFileName}
              meta={[localDateTimeLabel(asset.localDateTime), formatDuration(asset.duration)]
                .filter(Boolean)
                .join(' · ')}
              actions={
                <>
                  <span className="font-medium tabular-nums">{formatBytes(size)}</span>
                  <label className="flex size-11 cursor-pointer items-center justify-center">
                    <Checkbox
                      aria-label={`Choose ${asset.originalFileName}`}
                      checked={collection.handlers.selected.has(asset.id)}
                      onCheckedChange={() => collection.handlers.onToggle(asset.id, false)}
                    />
                  </label>
                </>
              }
            />
          ))}
      </Rows>
      {collection.tools}
    </>
  )
}
