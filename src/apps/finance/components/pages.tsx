import Link from 'next/link'
import type { ReactNode } from 'react'

import { ChevronLeftIcon, ChevronRightIcon } from '@/components/icons'
import { Button } from '@/components/ui/button'

/** Previous and next page of a list; nothing if it has one page. */
export function Pages({
  page,
  totalPages,
  href,
}: {
  page: number
  totalPages: number
  href: (page: number) => string
}) {
  if (totalPages <= 1) return null
  return (
    <nav aria-label="Pages" className="mt-auto flex items-center justify-center gap-4 pt-4">
      <LinkOrDisabled href={page > 1 ? href(page - 1) : null} label="Previous page">
        <ChevronLeftIcon />
      </LinkOrDisabled>
      <span className="text-sm text-muted-foreground">
        Page {page} of {totalPages}
      </span>
      <LinkOrDisabled href={page < totalPages ? href(page + 1) : null} label="Next page">
        <ChevronRightIcon />
      </LinkOrDisabled>
    </nav>
  )
}

/** An icon button that leads somewhere, or is off when there is nowhere to go. */
export function LinkOrDisabled({
  href,
  label,
  children,
}: {
  href: string | null
  label: string
  children: ReactNode
}) {
  if (!href) {
    return (
      <Button variant="outline" size="icon" aria-label={label} disabled>
        {children}
      </Button>
    )
  }
  return (
    <Button
      variant="outline"
      size="icon"
      aria-label={label}
      nativeButton={false}
      render={<Link href={href} />}
    >
      {children}
    </Button>
  )
}
