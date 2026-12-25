import { cn } from '@/lib/utils'

import type { Tone } from '../labels'

/** What the parts of the public status page share. */

export const cardClassName =
  'rounded-2xl bg-card text-card-foreground ring-1 ring-foreground/8 dark:ring-foreground/10'

const DOT: Record<Tone, string> = {
  'success-light': 'bg-emerald-600 dark:bg-emerald-500',
  'destructive-light': 'bg-destructive',
  'warning-light': 'bg-warning',
  'info-light': 'bg-info',
  secondary: 'bg-muted-foreground',
}

/** Only decoration: words or an icon next to it say the same. */
export function Dot({ tone, live = false }: { tone: Tone; live?: boolean }) {
  return (
    <span aria-hidden className={cn('relative size-2 shrink-0 rounded-full', DOT[tone])}>
      {live && (
        <span
          className={cn(
            'absolute inset-0 animate-ping rounded-full opacity-60 [animation-duration:2.5s] motion-reduce:hidden',
            DOT[tone],
          )}
        />
      )}
    </span>
  )
}

export function Section({
  title,
  hint,
  children,
}: {
  title: string
  hint?: string
  children: React.ReactNode
}) {
  return (
    <section className="grid min-w-0 gap-4">
      <div className="grid gap-x-8 gap-y-1 px-1 md:grid-cols-2 md:items-end">
        <h2 className="type-section wrap-anywhere">{title}</h2>
        {hint && (
          <p className="text-pretty text-muted-foreground md:max-w-sm md:justify-self-end md:text-right">
            {hint}
          </p>
        )}
      </div>
      {children}
    </section>
  )
}

export function Affected({ names }: { names: string[] }) {
  if (names.length === 0) return null
  return <p className="wrap-anywhere text-muted-foreground">Affects {names.join(', ')}</p>
}
