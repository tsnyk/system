import { BrandMark } from '@/apps/cms/components/brand'
import { cn } from '@/lib/utils'

/** The sidebar/app icon tile: a custom image when set, otherwise the default mark. */
export function BrandIcon({ src, className }: { src?: string | null; className?: string }) {
  if (src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- same-origin Payload file route
      <img
        src={src}
        alt=""
        className={cn('aspect-square size-8 shrink-0 rounded-lg object-cover', className)}
      />
    )
  }
  return (
    <span
      className={cn(
        'flex aspect-square size-8 shrink-0 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground',
        className,
      )}
    >
      <BrandMark className="size-4.5" />
    </span>
  )
}
