import { cn } from '@/lib/utils'

import { slipImage } from '../href'

/** The top of a slip: that is where the name and the amount are. */
export function SlipPicture({ id, className }: { id: number; className?: string }) {
  return (
    // A private picture of our own route; next/image would keep a copy.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={slipImage(id)}
      alt=""
      loading="lazy"
      decoding="async"
      className={cn('bg-muted object-cover object-top', className)}
    />
  )
}
