import Link from 'next/link'
import type React from 'react'

import { ArrowLeftIcon } from '@/components/icons'
import { SystemBrand } from '@/components/system-brand'
import { ThemeToggle } from '@/components/theme-toggle'
import { Button } from '@/components/ui/button'
import { LEGAL_PAGES } from '@/legal/pages'
import { DASHBOARD_PATH } from '@/lib/paths'
import { getSystemBranding } from '@/system/branding'

/** Public pages, readable without signing in, so they stand outside the sidebar. */
export default async function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col px-4">
      <header className="flex animate-in items-center justify-between gap-4 py-4 duration-300 fade-in-0">
        <SystemBrand {...(await getSystemBranding())} />
        <div className="flex items-center gap-1.5">
          <Button variant="ghost" size="sm" nativeButton={false} render={<Link href={DASHBOARD_PATH} />}>
            <ArrowLeftIcon className="transition-transform group-hover/button:-translate-x-0.5" />
            Dashboard
          </Button>
          <ThemeToggle />
        </div>
      </header>
      <main className="flex-1 py-8">{children}</main>
      <footer className="border-t py-6 text-sm text-muted-foreground">
        <nav aria-label="About this system" className="flex flex-wrap gap-x-5 gap-y-2">
          {LEGAL_PAGES.map(({ title, href }) => (
            <Link key={href} href={href} className="underline-offset-4 hover:text-foreground hover:underline">
              {title}
            </Link>
          ))}
        </nav>
      </footer>
    </div>
  )
}
