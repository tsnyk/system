import { cn } from '@/lib/utils'

import { KIND } from '../labels'
import type { DeviceKind } from '../types'

/** The photo, or the icon of its kind on a calm tile. Square unless `className` says otherwise. */
export function DevicePhoto({
  src,
  kind,
  name,
  fit = 'cover',
  className,
}: {
  src: string | null
  kind: DeviceKind
  name?: string
  fit?: 'cover' | 'contain'
  className?: string
}) {
  const Icon = KIND[kind].icon
  return (
    <div
      className={cn(
        'relative grid aspect-square place-items-center overflow-hidden rounded-xl bg-muted text-muted-foreground',
        className,
      )}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- private, session-protected photo
        <img
          src={src}
          alt={name ? `Photo of ${name}` : ''}
          className={cn('size-full', fit === 'cover' ? 'object-cover' : 'object-contain')}
          loading="lazy"
          decoding="async"
        />
      ) : (
        <Icon className="size-1/3 max-h-12 max-w-12" aria-hidden />
      )}
    </div>
  )
}
