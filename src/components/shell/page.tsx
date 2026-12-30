/**
 * Page building blocks. Every page is built from these, so all apps share one layout:
 *
 *   <PageContainer>                         centred, up to 1280px, 24px between sections
 *     <PageHeader title description actions />      1. title + one-line description, main action
 *     <Filters …> or <FilterToolbar …>               2. filters (bottom sheet on phones)
 *     <CardGrid> … </CardGrid>                       3. content: list pages
 *     <DetailLayout aside={<FactList …/>}> … </DetailLayout>   detail pages (2/3 + 1/3)
 *     <FormLayout><FormSection …/></FormLayout>      forms (one column, 640px, grouped cards)
 *   </PageContainer>
 *
 * Search: <SearchField> (glass pill), or `searchBarClassName` on an <InputGroup>.
 * States: <EmptyState>, <ErrorState>, <LoadingState> (and <CardGridSkeleton>, <DetailSkeleton>,
 * <FormSkeleton>) look like the content they stand in for.
 *
 * All blocks are plain markup and work in server components; <Filters> (./filters.tsx) is a
 * client component, re-exported here.
 */

import type { ReactNode } from 'react'
import type React from 'react'

import { CircleAlertIcon, SearchIcon } from '@/components/icons'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

/* ------------------------------------------------------------------------------------------ */
/* Page frame                                                                                  */
/* ------------------------------------------------------------------------------------------ */

/**
 * The page's column: centred, up to 1280px wide, 16px side padding on phones and 24px from md,
 * 24px between sections. Pass `data-loading=""` on loading pages (see PageTransition).
 */
export function PageContainer({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      className={cn(
        'mx-auto flex w-full max-w-[1280px] min-w-0 flex-1 flex-col gap-6 px-4 pt-6 pb-12 md:px-6',
        // Title, filters and content come in one after another (not on loading placeholders).
        '[&:not([data-loading])]:stagger',
        className,
      )}
      {...props}
    />
  )
}

/**
 * Title (28/36 semibold), an optional one-line description, and the page's main action(s) on the
 * right (below the title on phones). Put at most one primary <Button> in `actions`.
 */
export function PageHeader({
  title,
  description,
  actions,
  className,
}: {
  title: ReactNode
  description?: ReactNode
  actions?: ReactNode
  className?: string
}) {
  return (
    <header
      className={cn(
        'flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between',
        className,
      )}
    >
      <div className="grid min-w-0 gap-1">
        <h1 className="type-title text-balance break-words text-foreground">{title}</h1>
        {description && <p className="text-pretty text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  )
}

/**
 * A titled section of a page (20/28 semibold heading), with optional description and actions.
 * Sections are 24px apart inside PageContainer; the content sits 16px below the heading.
 */
export function PageSection({
  title,
  description,
  actions,
  children,
  className,
  ...props
}: Omit<React.ComponentProps<'section'>, 'title'> & {
  title?: ReactNode
  description?: ReactNode
  actions?: ReactNode
}) {
  return (
    <section className={cn('grid min-w-0 gap-4', className)} {...props}>
      {(title || actions) && (
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="grid min-w-0 gap-0.5">
            {title && <h2 className="type-section">{title}</h2>}
            {description && <p className="text-muted-foreground">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  )
}

export { Filters } from './filters'

/**
 * Class names that turn an <InputGroup> into the glass pill search bar (also used by
 * FilterToolbar). `bg-glass/70` replaces InputGroup's solid fill; `glass` adds blur, border, shadow.
 */
export const searchBarClassName = 'glass bg-glass/70 shadow-(--liquid-glass) rounded-full h-10 dark:bg-glass/70'

/**
 * The glass pill search bar: a search icon and an <input type="search">. Takes every <input>
 * prop (name, value, onChange, placeholder, aria-label …). Put it in Filters' `search`.
 */
export function SearchField({
  className,
  icon,
  ...props
}: React.ComponentProps<'input'> & { icon?: ReactNode }) {
  return (
    <InputGroup className={cn(searchBarClassName, className)}>
      <InputGroupAddon>{icon ?? <SearchIcon />}</InputGroupAddon>
      <InputGroupInput type="search" enterKeyHint="search" autoComplete="off" {...props} />
    </InputGroup>
  )
}

/* ------------------------------------------------------------------------------------------ */
/* Lists                                                                                       */
/* ------------------------------------------------------------------------------------------ */

const GRID_MIN = {
  /** covers, photos: 2 columns on a 360px phone */
  xs: 'grid-cols-[repeat(auto-fill,minmax(min(100%,9.5rem),1fr))]',
  sm: 'grid-cols-[repeat(auto-fill,minmax(min(100%,14rem),1fr))]',
  md: 'grid-cols-[repeat(auto-fill,minmax(min(100%,18rem),1fr))]',
  lg: 'grid-cols-[repeat(auto-fill,minmax(min(100%,22rem),1fr))]',
} as const

/**
 * Responsive card grid with 16px gaps. Columns fill the width; `min` is the smallest a card may
 * get (xs 152px, sm 224px, md 288px — default, lg 352px). Renders a <ul> when `list` is set (then
 * wrap each card in <li>), otherwise a <div>.
 */
export function CardGrid({
  min = 'md',
  list = false,
  className,
  ...props
}: React.ComponentProps<'div'> & { min?: keyof typeof GRID_MIN; list?: boolean }) {
  const Tag = (list ? 'ul' : 'div') as 'div'
  return <Tag className={cn('stagger grid gap-4', GRID_MIN[min], className)} {...props} />
}

/* ------------------------------------------------------------------------------------------ */
/* Detail pages                                                                                */
/* ------------------------------------------------------------------------------------------ */

/**
 * Detail page: `children` (the main content) take two thirds, `aside` (key facts) one third and
 * stays in view while scrolling. One column on phones and tablets, with the aside after the main
 * content (`asideFirst` puts it first there, e.g. for a cover image).
 */
export function DetailLayout({
  aside,
  asideFirst = false,
  children,
  className,
}: {
  aside?: ReactNode
  asideFirst?: boolean
  children: ReactNode
  className?: string
}) {
  return (
    <div className={cn('grid min-w-0 gap-6 lg:grid-cols-3', className)}>
      <div className="grid min-w-0 content-start gap-6 lg:col-span-2">{children}</div>
      {aside && (
        <aside
          className={cn(
            'grid min-w-0 content-start gap-4 lg:sticky lg:top-[calc(var(--safe-top)+var(--bar-top,5rem)+1rem)] lg:self-start',
            asideFirst && 'max-lg:order-first',
          )}
        >
          {aside}
        </aside>
      )}
    </div>
  )
}

/**
 * Key facts as a solid card of label/value rows, for DetailLayout's `aside`. Values may be any
 * node; rows whose value is null/undefined/'' are left out.
 */
export function FactList({
  title,
  items,
  className,
}: {
  title?: ReactNode
  items: { label: ReactNode; value: ReactNode; key?: string }[]
  className?: string
}) {
  const shown = items.filter(({ value }) => value !== null && value !== undefined && value !== '')
  return (
    <div className={cn('rounded-2xl bg-card p-5 ring-1 ring-foreground/8 dark:ring-foreground/10', className)}>
      {title && <h2 className="type-card-title mb-3">{title}</h2>}
      <dl className="grid gap-3">
        {shown.map(({ label, value, key }, index) => (
          <div key={key ?? index} className="grid min-w-0 gap-0.5">
            <dt className="type-caption text-muted-foreground">{label}</dt>
            <dd className="min-w-0 break-words">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

/* ------------------------------------------------------------------------------------------ */
/* Forms                                                                                       */
/* ------------------------------------------------------------------------------------------ */

/** Class names of FormLayout, for a <form> that should be the layout itself. */
export const formLayoutClassName = 'mx-auto flex w-full max-w-[640px] min-w-0 flex-col gap-6'

/**
 * Form column: one column, up to 640px wide, centred, 24px between its FormSections. Use it as
 * the <form>'s child, or put `formLayoutClassName` on the <form>.
 */
export function FormLayout({ className, ...props }: React.ComponentProps<'div'>) {
  return <div className={cn(formLayoutClassName, className)} {...props} />
}

/**
 * A group of related fields in a solid card (18px corners, 20px padding, fields 16px apart).
 * `footer` sits at the bottom on a muted strip, for a section's own buttons.
 */
export function FormSection({
  title,
  description,
  footer,
  children,
  className,
  ...props
}: Omit<React.ComponentProps<'section'>, 'title'> & {
  title?: ReactNode
  description?: ReactNode
  footer?: ReactNode
}) {
  return (
    <section
      className={cn(
        'overflow-hidden rounded-2xl bg-card ring-1 ring-foreground/8 dark:ring-foreground/10',
        className,
      )}
      {...props}
    >
      {(title || description) && (
        <div className="grid gap-0.5 px-5 pt-5">
          {title && <h2 className="type-card-title">{title}</h2>}
          {description && <p className="text-muted-foreground">{description}</p>}
        </div>
      )}
      <div className="grid gap-4 p-5">{children}</div>
      {footer && (
        <div className="flex flex-wrap items-center justify-end gap-2 border-t bg-muted/50 px-5 py-4">
          {footer}
        </div>
      )}
    </section>
  )
}

/**
 * The form's buttons, at the end of FormLayout: right-aligned on desktop, full width and stacked
 * (main action on top) on phones.
 */
export function FormActions({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      className={cn(
        'flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end',
        className,
      )}
      {...props}
    />
  )
}

/* ------------------------------------------------------------------------------------------ */
/* States                                                                                      */
/* ------------------------------------------------------------------------------------------ */

/**
 * Nothing to show yet: an accent-tinted icon, a title, a description and an optional action,
 * in a dashed card. `bare` drops the card (inside another card or sheet).
 */
export function EmptyState({
  icon,
  title,
  description,
  action,
  bare = false,
  className,
}: {
  icon?: ReactNode
  title: ReactNode
  description?: ReactNode
  action?: ReactNode
  bare?: boolean
  className?: string
}) {
  return (
    <Empty
      className={cn(
        !bare && 'border border-dashed border-foreground/15 bg-card/60',
        'animate-page',
        className,
      )}
    >
      <EmptyHeader>
        {icon && <EmptyMedia variant="icon">{icon}</EmptyMedia>}
        <EmptyTitle>{title}</EmptyTitle>
        {description && <EmptyDescription>{description}</EmptyDescription>}
      </EmptyHeader>
      {action && <EmptyContent className="flex-row flex-wrap justify-center">{action}</EmptyContent>}
    </Empty>
  )
}

/**
 * Something failed: like EmptyState, with a destructive-tinted icon (CircleAlertIcon unless
 * `icon` is given). Put "Try again" etc. in `action`. `reference` shows an error digest.
 */
export function ErrorState({
  icon,
  title,
  description,
  reference,
  action,
  className,
}: {
  icon?: ReactNode
  title: ReactNode
  description?: ReactNode
  reference?: ReactNode
  action?: ReactNode
  className?: string
}) {
  return (
    <Empty
      role="alert"
      className={cn('border border-destructive/20 bg-card/60 animate-page', className)}
    >
      <EmptyHeader>
        <EmptyMedia
          variant="icon"
          className="bg-destructive/10 text-destructive dark:bg-destructive/20"
        >
          {icon ?? <CircleAlertIcon className="animate-shake" />}
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        {description && <EmptyDescription>{description}</EmptyDescription>}
        {reference && <span className="mt-1 font-mono text-xs text-muted-foreground">{reference}</span>}
      </EmptyHeader>
      {action && <EmptyContent className="flex-row flex-wrap justify-center">{action}</EmptyContent>}
    </Empty>
  )
}

/** Skeleton of a PageHeader: title and description bars. */
export function PageHeaderSkeleton({ action = false }: { action?: boolean }) {
  return (
    <div className="flex items-end justify-between gap-4">
      <div className="grid gap-2">
        <Skeleton className="h-8 w-48 max-w-full" />
        <Skeleton className="h-4 w-72 max-w-[70vw]" />
      </div>
      {action && <Skeleton className="hidden h-10 w-32 rounded-full sm:block" />}
    </div>
  )
}

/** Skeleton of a CardGrid of `count` cards (same `min` as the real grid). */
export function CardGridSkeleton({
  count = 6,
  min = 'md',
  card = 'h-40',
}: {
  count?: number
  min?: keyof typeof GRID_MIN
  /** classes of each placeholder card, e.g. 'aspect-2/3' for covers */
  card?: string
}) {
  return (
    <div className={cn('grid gap-4', GRID_MIN[min])}>
      {Array.from({ length: count }, (_, i) => (
        <Skeleton key={i} className={cn('rounded-2xl', card)} />
      ))}
    </div>
  )
}

/** Skeleton of a DetailLayout: a large main block and a facts card. */
export function DetailSkeleton() {
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="grid content-start gap-4 lg:col-span-2">
        <Skeleton className="h-64 rounded-2xl" />
        <Skeleton className="h-32 rounded-2xl" />
      </div>
      <Skeleton className="h-72 rounded-2xl" />
    </div>
  )
}

/** Skeleton of a FormLayout with `sections` cards. */
export function FormSkeleton({ sections = 2 }: { sections?: number }) {
  return (
    <div className={formLayoutClassName}>
      {Array.from({ length: sections }, (_, i) => (
        <Skeleton key={i} className="h-56 rounded-2xl" />
      ))}
    </div>
  )
}

/**
 * A whole loading page (use it as `loading.tsx`): header skeleton plus a grid, detail or form
 * skeleton. It carries `data-loading`, so the page fades in once it replaces it.
 */
export function LoadingState({
  variant = 'grid',
  filters = variant === 'grid',
  action = false,
  count,
}: {
  variant?: 'grid' | 'detail' | 'form'
  filters?: boolean
  action?: boolean
  count?: number
}) {
  return (
    <PageContainer data-loading="" aria-busy="true" aria-label="Loading">
      <PageHeaderSkeleton action={action} />
      {filters && <Skeleton className="h-10 w-full max-w-sm rounded-full" />}
      {variant === 'grid' && <CardGridSkeleton count={count} />}
      {variant === 'detail' && <DetailSkeleton />}
      {variant === 'form' && <FormSkeleton sections={count} />}
    </PageContainer>
  )
}
