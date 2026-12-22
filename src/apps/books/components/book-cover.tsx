'use client'

import { useState } from 'react'

import { LibraryIcon } from '@/components/icons'
import { cn } from '@/lib/utils'

/**
 * Covers load straight from the source site, without a referrer. A missing or broken image
 * becomes a placeholder.
 */
export function BookCover({ src, className }: { src?: string | null; className?: string }) {
  const [broken, setBroken] = useState<string | null>(null)
  const frame = cn('aspect-2/3 w-16 shrink-0 self-start rounded-md border bg-muted', className)

  if (!src || broken === src || !/^https:\/\//i.test(src)) {
    return (
      <div className={cn(frame, 'flex items-center justify-center text-muted-foreground')}>
        <LibraryIcon className="size-6 opacity-50" />
      </div>
    )
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- third-party hosts, not proxied through us
    <img
      src={src}
      alt=""
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setBroken(src)}
      className={cn(frame, 'object-cover')}
    />
  )
}
