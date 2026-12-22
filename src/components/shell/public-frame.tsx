import Link from 'next/link'
import type { ReactNode } from 'react'

import { LEGAL_PAGES } from '@/legal/pages'
import { cn } from '@/lib/utils'

import { SystemMotif } from './system-motif'

/**
 * Frame of the pages outside the shell (public page, sign-in, legal pages): the system's motif
 * behind everything, one floating glass header pill, and a quiet footer with the legal links.
 * They use the system's own accent (285).
 */

/** The system motif, very faint and fixed behind the page. Decorative only. */
export function PublicBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-1 overflow-hidden text-primary opacity-[0.07] [mask-image:radial-gradient(ellipse_at_center,transparent_15%,black_75%)] dark:opacity-[0.09]"
    >
      <SystemMotif className="size-full" />
    </div>
  )
}

/**
 * Floating glass header pill: `brand` on the left, `children` (actions) on the right.
 * `width` is the max width of the column it lines up with.
 */
export function PublicHeader({
  brand,
  children,
  width = 'max-w-[1280px]',
  sticky = false,
}: {
  brand: ReactNode
  children?: ReactNode
  width?: string
  sticky?: boolean
}) {
  return (
    <div className={cn('z-20 px-2 pt-2 md:px-3 md:pt-3', sticky && 'sticky top-0')}>
      <header
        className={cn(
          'glass mx-auto flex h-14 w-full animate-page items-center justify-between gap-3 rounded-full pr-2 pl-3',
          width,
        )}
      >
        <div className="min-w-0">{brand}</div>
        {children && <div className="flex shrink-0 items-center gap-1.5">{children}</div>}
      </header>
    </div>
  )
}

/** The legal links, centred or left-aligned, for the bottom of a public page. */
export function LegalLinks({ className }: { className?: string }) {
  return (
    <nav
      aria-label="About this system"
      className={cn('flex flex-wrap gap-x-5 gap-y-2 text-muted-foreground', className)}
    >
      {LEGAL_PAGES.map(({ title, href }) => (
        <Link
          key={href}
          href={href}
          className="rounded-sm underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          {title}
        </Link>
      ))}
    </nav>
  )
}
