'use client'

import { useClerk, useUser } from '@clerk/nextjs'
import NextLink from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { useEffect, useRef, useState, type ReactNode } from 'react'

import {
  ArrowLeftIcon,
  BellIcon,
  CloudUploadIcon,
  HardDriveIcon,
  LogOutIcon,
  SearchIcon,
  ServerIcon,
  Settings2Icon,
  SquareUserRoundIcon,
  UserIcon,
} from '@/components/icons'
import { useAccountDialog } from '@/components/shell/account-dialog'
import { ThemeToggle } from '@/components/theme-toggle'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { IMMICH_SIGN_IN_PATH } from '@/lib/paths'

import { dashboardPath, IMMICH_PATH } from '../../href'
import { ImmichLogo } from '../../motif'
import { rememberSearch } from '../../recent-searches'
import { parseSearch, searchParams } from '../../search'
import { countEntries, uploadedPart } from '../../upload/queue'
import { useUploads } from '../../upload/uploads'
import { FILTERS_EVENT, FILTERS_PARAM } from '../events'
import Link, { useImmichPathname, useImmichRouter } from '../link'

const SEARCH_PAGE = `${IMMICH_PATH}/search`

/** Logo, search, upload, notifications and account. `unread` marks new notifications. */
export function TopBar({ unread }: { unread: ReactNode }) {
  return (
    <header className="sticky top-0 z-30 border-b bg-background/85 pt-(--safe-top) backdrop-blur-xl">
      <div className="flex h-14 items-center gap-1 pr-[calc(0.5rem+var(--safe-right))] pl-[calc(0.75rem+var(--safe-left))] md:h-16 md:gap-1.5 md:pr-[calc(1rem+var(--safe-right))]">
        <Link
          href={IMMICH_PATH}
          aria-label="Immich, all photos"
          className="flex shrink-0 items-center gap-2.5 rounded-full pr-2 outline-none focus-visible:ring-3 focus-visible:ring-ring lg:w-50"
        >
          <span className="flex size-9 items-center justify-center rounded-[11px] bg-primary text-primary-foreground">
            <ImmichLogo className="size-5" />
          </span>
          <span className="text-base font-semibold tracking-tight">Immich</span>
        </Link>
        <TopSearch />
        <div className="ml-auto flex shrink-0 items-center gap-0.5 md:gap-1.5">
          <UploadButton />
          <Button
            variant="ghost"
            size="icon"
            nativeButton={false}
            render={<Link href={`${IMMICH_PATH}/notifications`} />}
          >
            <BellIcon />
            <span className="sr-only">Notifications</span>
            {unread}
          </Button>
          <ThemeToggle />
          <AccountMenu />
        </div>
      </div>
    </header>
  )
}

function TopSearch() {
  const params = useSearchParams()
  const query = params.get('q') ?? ''
  const here = useImmichPathname() === SEARCH_PAGE
  // A search chosen elsewhere (a recent one, another tab) fills the field again.
  return <SearchForm key={here ? query : ''} here={here} address={here ? params.toString() : ''} />
}

function SearchForm({ here, address }: { here: boolean; address: string }) {
  const router = useImmichRouter()
  const search = parseSearch(new URLSearchParams(address))
  const [query, setQuery] = useState(search.query ?? '')
  const field = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'k' || !(event.metaKey || event.ctrlKey)) return
      // Not from behind the viewer or a dialog.
      if (document.querySelector('[role=dialog], [role=alertdialog]')) return
      event.preventDefault()
      field.current?.focus()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  return (
    <form
      role="search"
      className="mx-auto w-full max-w-2xl min-w-0 max-md:hidden"
      onSubmit={(event) => {
        event.preventDefault()
        const words = query.trim()
        // On the search page the filters stay; words describe a new search, not "looks like this".
        const next = searchParams({
          ...search,
          query: words,
          ...(words && { similarTo: undefined }),
        })
        if (words) rememberSearch(next.toString())
        router.push(`${SEARCH_PAGE}${next.size ? `?${next}` : ''}`)
      }}
    >
      <InputGroup className="h-11 rounded-full border-transparent bg-foreground/6 dark:bg-foreground/8">
        <InputGroupAddon>
          <SearchIcon />
        </InputGroupAddon>
        <InputGroupInput
          ref={field}
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          aria-label="Search your photos"
          placeholder="Search your photos"
          maxLength={200}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <InputGroupAddon align="inline-end">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Search filters"
            title="Search filters"
            onClick={() =>
              here
                ? window.dispatchEvent(new Event(FILTERS_EVENT))
                : router.push(`${SEARCH_PAGE}?${FILTERS_PARAM}=open`)
            }
          >
            <Settings2Icon />
          </Button>
        </InputGroupAddon>
      </InputGroup>
    </form>
  )
}

/** Opens the upload page. While files are on their way it shows how far they are. */
function UploadButton() {
  const entries = useUploads()
  const { waiting, uploading } = countEntries(entries)
  const left = waiting + uploading
  const percent = Math.round(uploadedPart(entries) * 100)
  return (
    <Button
      variant={left > 0 ? 'secondary' : 'ghost'}
      className="max-lg:size-10 max-lg:px-0"
      nativeButton={false}
      render={<Link href={`${IMMICH_PATH}/upload`} />}
    >
      {left > 0 ? <Ring percent={percent} /> : <CloudUploadIcon />}
      <span className="max-lg:sr-only">{left > 0 ? `Uploading ${percent}%` : 'Upload'}</span>
    </Button>
  )
}

function Ring({ percent }: { percent: number }) {
  return (
    <svg viewBox="0 0 20 20" className="size-5 -rotate-90 text-primary" fill="none" aria-hidden>
      <circle cx="10" cy="10" r="8" stroke="currentColor" strokeWidth="3" opacity="0.2" />
      <circle
        cx="10"
        cy="10"
        r="8"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        pathLength={100}
        // A little from the start, so that there is something to see.
        strokeDasharray={`${Math.max(4, percent)} 100`}
        className="transition-[stroke-dasharray] duration-300"
      />
    </svg>
  )
}

function AccountMenu() {
  const { user } = useUser()
  const { signOut } = useClerk()
  const account = useAccountDialog()
  const pathname = usePathname()
  const email = user?.primaryEmailAddress?.emailAddress
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" size="icon" aria-label="Account menu" />}
      >
        <Avatar className="size-8">
          {user?.imageUrl && <AvatarImage src={user.imageUrl} alt="" />}
          <AvatarFallback>
            <UserIcon />
          </AvatarFallback>
        </Avatar>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="min-w-60 *:data-[slot=dropdown-menu-item]:min-h-10"
      >
        <DropdownMenuGroup>
          <DropdownMenuLabel className="font-normal">
            <span className="grid text-sm leading-tight">
              <span className="truncate font-medium text-foreground">
                {user?.fullName || user?.username || 'Account'}
              </span>
              {email && <span className="truncate text-xs text-muted-foreground">{email}</span>}
            </span>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem render={<Link href={`${IMMICH_PATH}/account`} />}>
          <UserIcon /> Immich account
        </DropdownMenuItem>
        <DropdownMenuItem render={<Link href={`${IMMICH_PATH}/settings`} />}>
          <Settings2Icon /> Settings
        </DropdownMenuItem>
        <DropdownMenuItem render={<Link href={`${IMMICH_PATH}/server`} />}>
          <HardDriveIcon /> Storage
        </DropdownMenuItem>
        <DropdownMenuItem render={<Link href={`${IMMICH_PATH}/admin`} />}>
          <ServerIcon /> Administration
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {/* The same page there. */}
        <DropdownMenuItem render={<NextLink href={dashboardPath(pathname)} />}>
          <ArrowLeftIcon /> Back to System
        </DropdownMenuItem>
        <DropdownMenuItem onClick={account.open}>
          <SquareUserRoundIcon /> Account &amp; connections
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          onClick={() => signOut({ redirectUrl: IMMICH_SIGN_IN_PATH })}
        >
          <LogOutIcon /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
