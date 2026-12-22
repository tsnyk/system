'use client'

import { useState } from 'react'

import { PackageIcon } from '@/components/icons'
import { cn } from '@/lib/utils'

export const photoSrc = (file: string) => `/items/images/${encodeURIComponent(file)}`

/**
 * A square photo that fades in. A missing or broken one becomes a placeholder. Inside a
 * `group/item` it zooms on hover.
 */
export function ItemPhoto({
  src,
  alt = '',
  fit = 'cover',
  className,
}: {
  src?: string | null
  alt?: string
  fit?: 'cover' | 'contain'
  className?: string
}) {
  const [loaded, setLoaded] = useState<string | null>(null)
  const [broken, setBroken] = useState<string | null>(null)
  const frame = cn(
    'relative aspect-square w-full shrink-0 overflow-hidden rounded-md border bg-muted',
    className,
  )

  if (!src || broken === src) {
    return (
      <div className={cn(frame, 'flex items-center justify-center text-muted-foreground')}>
        <PackageIcon className="size-8 animate-pop opacity-40" />
        {src && alt && <span className="sr-only">{alt} (could not be loaded)</span>}
      </div>
    )
  }
  return (
    <div className={frame}>
      {/* eslint-disable-next-line @next/next/no-img-element -- private files, already resized */}
      <img
        key={src}
        // A cached image can finish before hydration, when nobody listens for its events yet.
        ref={(img) => {
          if (img?.complete) (img.naturalWidth > 0 ? setLoaded : setBroken)(src)
        }}
        src={src}
        alt={alt}
        loading="lazy"
        decoding="async"
        onLoad={() => setLoaded(src)}
        onError={() => setBroken(src)}
        className={cn(
          'absolute inset-0 size-full transition-[opacity,scale] duration-300 group-hover/item:scale-105',
          fit === 'cover' ? 'object-cover' : 'object-contain',
          loaded !== src && 'opacity-0',
        )}
      />
    </div>
  )
}
