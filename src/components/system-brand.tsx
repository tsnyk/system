import { LayoutGridIcon } from '@/components/icons'

export const SYSTEM_NAME = 'System'

export function SystemBrand({ className }: { className?: string }) {
  return (
    <div className={className}>
      <div className="flex items-center gap-2.5">
        <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <LayoutGridIcon className="size-4.5" />
        </span>
        <span className="text-sm font-semibold tracking-tight">{SYSTEM_NAME}</span>
      </div>
    </div>
  )
}
