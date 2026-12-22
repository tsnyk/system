import { LayoutGridIcon } from '@/components/icons'
import { cn } from '@/lib/utils'

/** Used until another name is set on /-/customization. */
export const SYSTEM_NAME = 'System'

export interface SystemLook {
  name: string
  iconUrl: string | null
}

export function SystemIcon({ src, className }: { src?: string | null; className?: string }) {
  if (src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- small, and already the right size
      <img
        src={src}
        alt=""
        className={cn('size-8 shrink-0 rounded-lg object-contain', className)}
      />
    )
  }
  return (
    <span
      className={cn(
        'flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground',
        className,
      )}
    >
      <LayoutGridIcon className="size-[56%]" />
    </span>
  )
}

/** Icon and name side by side. */
export function SystemBrand({ name, iconUrl }: SystemLook) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <SystemIcon src={iconUrl} />
      <span className="truncate text-sm font-semibold tracking-tight">{name}</span>
    </div>
  )
}
