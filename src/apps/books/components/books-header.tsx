import { UserButton } from '@clerk/nextjs'
import Link from 'next/link'

import { LayoutDashboardIcon, LibraryIcon } from '@/components/icons'
import { ThemeToggle } from '@/components/theme-toggle'
import { Button } from '@/components/ui/button'

export function BooksHeader() {
  return (
    <header className="flex h-14 items-center justify-between gap-2 border-b px-4 md:px-6">
      <Link href="/books" className="flex items-center gap-2 font-semibold">
        <LibraryIcon className="size-5" /> Books
      </Link>
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" nativeButton={false} render={<Link href="/" />}>
          <LayoutDashboardIcon /> All apps
        </Button>
        <ThemeToggle />
        <UserButton />
      </div>
    </header>
  )
}
