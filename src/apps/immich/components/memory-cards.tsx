'use client'

import { useState } from 'react'

import { cn } from '@/lib/utils'

import { formatCount } from '../format'
import { thumbnailSrc } from '../href'
import type { Memory } from '../memories'
import { MemoryStory, memoryTitle } from './memory-story'

/** Memories as cards; a click plays them. `strip` puts them in one row that scrolls sideways. */
export function MemoryCards({ memories, strip = false }: { memories: Memory[]; strip?: boolean }) {
  const [changed, setChanged] = useState<{ from: Memory[]; list: Memory[] } | null>(null)
  const list = changed?.from === memories ? changed.list : memories
  const [openId, setOpenId] = useState<string | null>(null)
  return (
    <>
      <ul
        className={
          strip
            ? 'flex snap-x gap-3 overflow-x-auto overscroll-x-contain px-1 py-1'
            : 'grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5'
        }
      >
        {list.map((memory) => (
          <li
            key={memory.id}
            className={cn('min-w-0', strip && 'w-36 shrink-0 snap-start sm:w-44')}
          >
            <button
              type="button"
              className="relative block aspect-3/4 w-full overflow-hidden rounded-[18px] bg-muted text-left text-white outline-none focus-visible:ring-3 focus-visible:ring-ring"
              onClick={() => setOpenId(memory.id)}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- served with the session */}
              <img
                src={thumbnailSrc(
                  memory.assets[0].id,
                  'preview',
                  memory.assets[0].thumbhash ?? undefined,
                )}
                alt=""
                loading="lazy"
                className="absolute inset-0 size-full object-cover"
              />
              <span className="absolute inset-x-0 bottom-0 grid bg-gradient-to-t from-black/80 to-transparent p-3 pt-10">
                <span className="truncate font-semibold">{memoryTitle(memory)}</span>
                <span className="text-sm text-white/80">
                  {formatCount(memory.assets.length, 'photo')}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <MemoryStory
        memories={list}
        openId={openId}
        onOpen={setOpenId}
        onChange={(next) => setChanged({ from: memories, list: next })}
      />
    </>
  )
}
