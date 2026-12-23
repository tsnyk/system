'use client'

import type { ReactNode } from 'react'

import type { Level } from '../format'

import { ChevronRightIcon, CircleAlertIcon, TriangleAlertIcon } from '@/components/icons'
import { cn } from '@/lib/utils'

import { formatPercent, NOT_REPORTED } from '../format'

export function LevelNote({ level, className }: { level: Level; className?: string }) {
  if (!level.label) return null
  const Icon = level.tone === 'critical' ? CircleAlertIcon : TriangleAlertIcon
  return (
    <span className={cn('inline-flex items-center gap-1 text-xs font-medium', className)}>
      <Icon
        className={cn(
          'size-3.5 shrink-0',
          level.tone === 'critical' ? 'text-destructive' : 'text-warning',
        )}
      />
      {level.label}
    </span>
  )
}

const FILLS = {
  // Calm by default: a neutral track with the accent; colour only when something is wrong.
  normal: ['bg-foreground/8', 'bg-primary'],
  warning: ['bg-warning/20', 'bg-warning'],
  critical: ['bg-destructive/15', 'bg-destructive'],
}

/** A thin bar from 0 to 100%. An unknown value leaves it grey and says so. */
export function Meter({
  label,
  value,
  tone = 'normal',
  decorative = false,
  className,
}: {
  label: string
  value: number | null
  tone?: Level['tone']
  /** The text next to it already says everything. */
  decorative?: boolean
  className?: string
}) {
  const [track, fill] = value === null ? ['bg-muted', ''] : FILLS[tone]
  const width = Math.min(Math.max(value ?? 0, 0), 100)
  if (value === null)
    return (
      <div
        role="img"
        aria-label={`${label}: ${NOT_REPORTED}`}
        className={cn('h-1.5 rounded-full', track, className)}
      />
    )
  return (
    <div
      {...(decorative
        ? { 'aria-hidden': true }
        : {
            role: 'meter',
            'aria-label': label,
            'aria-valuemin': 0,
            'aria-valuemax': 100,
            'aria-valuenow': Math.round(width),
            'aria-valuetext': formatPercent(value),
          })}
      className={cn('h-1.5 overflow-hidden rounded-full', track, className)}
    >
      <div
        className={cn('h-full rounded-full transition-[width] duration-500', fill)}
        style={{ width: `${width}%` }}
      />
    </div>
  )
}

/** Name on the left, value on the right; use inside a `<dl>`. */
export function Fact({
  label,
  meter,
  children,
}: {
  label: ReactNode
  /** A bar under the value */
  meter?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-4 gap-y-1.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right tabular-nums wrap-anywhere">{children}</dd>
      {meter && <dd className="col-span-2">{meter}</dd>}
    </div>
  )
}

export function Disclosure({
  summary,
  children,
  onOpenChange,
}: {
  summary: ReactNode
  children: ReactNode
  onOpenChange?: (open: boolean) => void
}) {
  return (
    <details
      className="group/details"
      onToggle={(event) => onOpenChange?.(event.currentTarget.open)}
    >
      <summary className="flex min-h-10 w-fit cursor-pointer list-none items-center gap-1 rounded-lg text-sm text-muted-foreground transition-colors duration-150 outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
        <ChevronRightIcon className="size-4 transition-transform group-open/details:rotate-90" />
        {summary}
      </summary>
      <div className="pt-3">{children}</div>
    </details>
  )
}

/** Wide tables scroll inside their own box, also by keyboard. */
export function TableBox({
  label,
  className,
  children,
}: {
  label: string
  className?: string
  children: ReactNode
}) {
  return (
    <div
      role="region"
      aria-label={label}
      tabIndex={0}
      className={cn(
        'max-w-full overflow-auto overscroll-x-contain rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
        className,
      )}
    >
      <table className="w-full text-sm tabular-nums [&_td]:py-1.5 [&_td]:pr-4 [&_td]:whitespace-nowrap [&_td:last-child]:pr-0 [&_th]:py-1.5 [&_th]:pr-4 [&_th]:text-left [&_th]:font-medium [&_th]:whitespace-nowrap [&_th:last-child]:pr-0 [&_thead_th]:text-xs [&_thead_th]:text-muted-foreground [&_tbody_tr]:border-t">
        {children}
      </table>
    </div>
  )
}
