import { cn } from '@/lib/utils'

/** "System • Bookcheck", with the name set on /-/customization. Only a long name is cut off. */
export function BookcheckTitle({ name, className }: { name: string; className?: string }) {
  return (
    <h1 className={cn('flex min-w-0 whitespace-pre', className)}>
      <span className="truncate">{name}</span>
      <span className="shrink-0"> • Bookcheck</span>
    </h1>
  )
}
