import Link from 'next/link'
import type React from 'react'

import { getSession } from '@/auth/session'
import { ArrowRightIcon } from '@/components/icons'
import { MotionPreferences } from '@/components/motion-preferences'
import {
  LegalLinks,
  PublicBackdrop,
  publicFrameClassName,
  PublicHeader,
} from '@/components/shell/public-frame'
import { SystemBrand } from '@/components/shell/system-brand'
import { ThemeToggle } from '@/components/theme-toggle'
import { Button } from '@/components/ui/button'
import { SIGN_IN_PATH } from '@/auth/clerk'
import { DASHBOARD_PATH } from '@/lib/paths'
import { getSystemBranding } from '@/system/branding'

/** Frame of the page everyone can see. */
export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const signedIn = (await getSession()).status === 'ok'
  return (
    <div className={publicFrameClassName}>
      <PublicBackdrop />
      <PublicHeader brand={<SystemBrand {...await getSystemBranding()} />} sticky>
        <ThemeToggle />
        <Button
          nativeButton={false}
          render={<Link href={signedIn ? DASHBOARD_PATH : SIGN_IN_PATH} prefetch={false} />}
        >
          {signedIn ? 'Dashboard' : 'Sign in'}
          <ArrowRightIcon />
        </Button>
      </PublicHeader>
      <main className="flex flex-1 flex-col pt-4">
        <MotionPreferences>{children}</MotionPreferences>
      </main>
      <footer className="mx-auto w-full max-w-[1280px] px-4 py-6 text-sm md:px-6">
        <LegalLinks className="border-t pt-6" />
      </footer>
    </div>
  )
}
