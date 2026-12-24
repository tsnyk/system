import type React from 'react'

import {
  LegalLinks,
  PublicBackdrop,
  publicFrameClassName,
  PublicHeader,
} from '@/components/shell/public-frame'
import { SystemBrand } from '@/components/shell/system-brand'
import { ThemeToggle } from '@/components/theme-toggle'
import { getSystemBranding } from '@/system/branding'

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className={publicFrameClassName}>
      <PublicBackdrop />
      <PublicHeader brand={<SystemBrand {...await getSystemBranding()} />} width="max-w-3xl">
        <ThemeToggle />
      </PublicHeader>
      <div className="flex flex-1 items-center justify-center px-4 py-10 pb-16">{children}</div>
      <footer className="flex justify-center p-6 text-xs">
        <LegalLinks className="justify-center" />
      </footer>
    </main>
  )
}
