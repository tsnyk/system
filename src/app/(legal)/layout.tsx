import Link from 'next/link'
import type React from 'react'

import { ArrowLeftIcon } from '@/components/icons'
import {
  LegalLinks,
  PublicBackdrop,
  publicFrameClassName,
  PublicHeader,
} from '@/components/shell/public-frame'
import { SystemBrand } from '@/components/shell/system-brand'
import { ThemeToggle } from '@/components/theme-toggle'
import { Button } from '@/components/ui/button'
import { DASHBOARD_PATH } from '@/lib/paths'
import { getSystemBranding } from '@/system/branding'

/** Public pages, readable without signing in, so they stand outside the sidebar. */
export default async function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={publicFrameClassName}>
      <PublicBackdrop />
      <PublicHeader brand={<SystemBrand {...await getSystemBranding()} />} width="max-w-3xl" sticky>
        <Button variant="ghost" nativeButton={false} render={<Link href={DASHBOARD_PATH} />}>
          <ArrowLeftIcon />
          Dashboard
        </Button>
        <ThemeToggle />
      </PublicHeader>
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 md:py-10">
        {/* Long text: one solid, calm card. */}
        <div className="rounded-3xl bg-card p-5 ring-1 ring-foreground/8 sm:p-8 md:p-10 dark:ring-foreground/10">
          {children}
        </div>
      </main>
      <footer className="mx-auto w-full max-w-3xl px-4 py-6 text-sm">
        <LegalLinks className="px-1" />
      </footer>
    </div>
  )
}
