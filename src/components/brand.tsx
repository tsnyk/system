import { cn } from '@/lib/utils'

/** The CMS mark: a folded page. Inherits `currentColor`. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={cn('size-4', className)}>
      <path
        d="M6 3.75h8.25L18 7.5v12.75H6V3.75Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M14.25 3.75V7.5H18" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M9 12h6M9 15.5h4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  )
}

export function BrandLockup({
  name = 'Personal CMS',
  subtitle = 'Content studio',
  iconSrc,
  className,
}: {
  name?: string
  subtitle?: string
  iconSrc?: string | null
  className?: string
}) {
  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      {iconSrc ? (
        // eslint-disable-next-line @next/next/no-img-element -- same-origin Payload file route
        <img src={iconSrc} alt="" className="size-8 rounded-lg object-cover" />
      ) : (
        <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <BrandMark className="size-4.5" />
        </span>
      )}
      <span className="grid leading-tight">
        <span className="text-sm font-semibold tracking-tight">{name}</span>
        {subtitle && <span className="text-xs text-muted-foreground">{subtitle}</span>}
      </span>
    </div>
  )
}
