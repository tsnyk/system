import type { ComponentProps } from 'react'

import { cn } from '@/lib/utils'

/**
 * `<details>` that opens and closes smoothly. Browsers that cannot animate to `height: auto`
 * only fade it in; the others open it at once.
 */
export function SmoothDetails({ className, ...props }: ComponentProps<'details'>) {
  return (
    <details
      className={cn(
        '[interpolate-size:allow-keywords] details-content:h-0 details-content:overflow-clip details-content:opacity-0',
        'details-content:transition-[height,opacity,content-visibility] details-content:transition-discrete details-content:duration-250',
        'open:details-content:h-auto open:details-content:opacity-100 motion-reduce:details-content:transition-none',
        className,
      )}
      {...props}
    />
  )
}
