'use client'

import { useState } from 'react'

import { LibraryIcon } from '@/components/icons'
import { cn } from '@/lib/utils'

/**
 * Covers load straight from the source site, without a referrer, and fade in. A missing or
 * broken image becomes a placeholder. The frame is solid, with a hairline ring.
 */
export function BookCover({ src, className }: { src?: string | null; className?: string }) {
  const [loaded, setLoaded] = useState<string | null>(null)
  const [broken, setBroken] = useState<string | null>(null)
  const frame = cn(
    'relative aspect-2/3 w-16 shrink-0 self-start overflow-hidden rounded-[10px] bg-muted ring-1 ring-foreground/8 dark:ring-foreground/10',
    className,
  )

  if (!src || broken === src || !/^https:\/\//i.test(src)) {
    return (
      <div className={cn(frame, 'flex items-center justify-center text-muted-foreground')}>
        <LibraryIcon className="size-6 animate-pop opacity-50" />
      </div>
    )
  }
  return (
    <div className={frame}>
      {/* eslint-disable-next-line @next/next/no-img-element -- third-party hosts, not proxied through us */}
      <img
        key={src}
        // A cached image can finish before hydration, when nobody listens for its events yet.
        ref={(img) => {
          if (img?.complete) (img.naturalWidth > 0 ? setLoaded : setBroken)(src)
        }}
        src={src}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
        onLoad={() => setLoaded(src)}
        onError={() => setBroken(src)}
        className={cn(
          'absolute inset-0 size-full object-cover transition-opacity duration-300',
          loaded !== src && 'opacity-0',
        )}
      />
    </div>
  )
}
