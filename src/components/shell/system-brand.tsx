import { SystemLogo } from '@/components/shell/system-motif'
import { cn } from '@/lib/utils'
import type { Accent } from '@/system/accent'

/** Used until another name is set on /-/customization. */
export const SYSTEM_NAME = 'System'

export interface SystemLook {
  name: string
  iconUrl: string | null
  /** The system's own colour, chosen on /-/customization */
  accent: Accent
}

export function SystemIcon({ src, className }: { src?: string | null; className?: string }) {
  if (src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- small, and already the right size
      <img
        src={src}
        alt=""
        className={cn('size-8 shrink-0 rounded-[10px] object-contain', className)}
      />
    )
  }
  return (
    <span
      className={cn(
        'flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-primary text-primary-foreground shadow-[inset_0_1px_0_oklch(1_0_0/20%)]',
        className,
      )}
    >
      <SystemLogo className="size-[62%]" />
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
