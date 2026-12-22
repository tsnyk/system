import Link from 'next/link'
import type React from 'react'

import { getSession } from '@/auth/session'
import { ArrowRightIcon } from '@/components/icons'
import { MotionPreferences } from '@/components/motion-preferences'
import { SystemBrand } from '@/components/system-brand'
import { ThemeToggle } from '@/components/theme-toggle'
import { Button } from '@/components/ui/button'
import { SIGN_IN_PATH } from '@/lib/clerk'
import { DASHBOARD_PATH } from '@/lib/paths'
import { LEGAL_PAGES } from '@/legal/pages'
import { getSystemBranding } from '@/system/branding'

/** Frame of the page everyone can see. */
export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const signedIn = (await getSession()).status === 'ok'
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-20 border-b bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-14 w-full max-w-7xl items-center justify-between gap-4 px-4 md:px-6">
          <SystemBrand {...await getSystemBranding()} />
          <div className="flex items-center gap-1.5">
            <ThemeToggle />
            <Button
              nativeButton={false}
              render={<Link href={signedIn ? DASHBOARD_PATH : SIGN_IN_PATH} prefetch={false} />}
            >
              {signedIn ? 'Dashboard' : 'Sign in'}
              <ArrowRightIcon className="transition-transform group-hover/button:translate-x-0.5" />
            </Button>
          </div>
        </div>
      </header>
      <main className="flex flex-1 flex-col">
        <MotionPreferences>{children}</MotionPreferences>
      </main>
      <footer className="mx-auto w-full max-w-7xl px-4 py-6 text-sm text-muted-foreground md:px-6">
        <nav
          aria-label="About this system"
          className="flex flex-wrap gap-x-5 gap-y-2 border-t pt-6"
        >
          {LEGAL_PAGES.map(({ title, href }) => (
            <Link
              key={href}
              href={href}
              className="underline-offset-4 hover:text-foreground hover:underline"
            >
              {title}
            </Link>
          ))}
        </nav>
      </footer>
    </div>
  )
}
