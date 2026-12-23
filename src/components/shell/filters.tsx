'use client'

import { useState, type ReactNode } from 'react'

import { Settings2Icon } from '@/components/icons'
import { Badge } from '@/components/reui/badge'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { cn } from '@/lib/utils'

/* ------------------------------------------------------------------------------------------ */

/**
 * A row of filter controls. On desktop (md and up) `children` sit inline after `search`; on
 * phones they move into a bottom sheet opened by a "Filters" button, and only `search` stays.
 * `children` is rendered twice (inline, and in the sheet while it is open), so give controls no
 * fixed `id`. For lists whose state
 * is in the URL, prefer <FilterToolbar> (src/components/filter-toolbar.tsx), which already works
 * like this.
 *
 * @param search      always visible, e.g. a <SearchField>
 * @param activeCount how many filters are on; shown as a badge on the phone button
 * @param label       text of the phone button and the sheet's title (default "Filters")
 * @param doneLabel   button that closes the sheet (default "Done")
 * @param onClear     if given, the sheet shows a "Clear filters" button
 */
export function Filters({
  search,
  children,
  activeCount = 0,
  label = 'Filters',
  doneLabel = 'Done',
  onClear,
  className,
}: {
  search?: ReactNode
  children?: ReactNode
  activeCount?: number
  label?: string
  doneLabel?: string
  onClear?: () => void
  className?: string
}) {
  const [open, setOpen] = useState(false)
  return (
    <div
      className={cn(
        'flex min-w-0 flex-col gap-2 md:flex-row md:flex-wrap md:items-center',
        className,
      )}
    >
      <div className="flex min-w-0 gap-2 md:contents">
        {search && <div className="min-w-0 flex-1 md:max-w-sm">{search}</div>}
        {children && (
          <Button variant="outline" className="md:hidden" onClick={() => setOpen(true)}>
            <Settings2Icon /> {label}
            {activeCount > 0 && (
              <Badge size="sm" className="animate-pop">
                {activeCount}
              </Badge>
            )}
          </Button>
        )}
      </div>
      {children && <div className="hidden flex-wrap items-center gap-2 md:flex">{children}</div>}
      {children && (
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetContent side="bottom" className="md:hidden">
            <SheetHeader>
              <SheetTitle>{label}</SheetTitle>
            </SheetHeader>
            <div className="grid min-h-0 gap-3 overflow-y-auto overscroll-contain px-5 py-1 *:w-full">
              {children}
            </div>
            <SheetFooter className="flex-row">
              {onClear && (
                <Button
                  variant="outline"
                  className="flex-1"
                  disabled={activeCount === 0}
                  onClick={() => {
                    onClear()
                    setOpen(false)
                  }}
                >
                  Clear filters
                </Button>
              )}
              <SheetClose render={<Button className="flex-1" />}>{doneLabel}</SheetClose>
            </SheetFooter>
          </SheetContent>
        </Sheet>
      )}
    </div>
  )
}
