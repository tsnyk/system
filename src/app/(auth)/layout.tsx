import Link from 'next/link'
import type React from 'react'

import { SystemBrand } from '@/components/system-brand'
import { ThemeToggle } from '@/components/theme-toggle'
import { LEGAL_PAGES } from '@/legal/pages'
import { getSystemBranding } from '@/system/branding'

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-dvh flex-col">
      <header className="flex animate-in fade-in-0 duration-300 items-center justify-between p-4">
        <SystemBrand {...(await getSystemBranding())} />
        <ThemeToggle />
      </header>
      <div className="flex flex-1 items-center justify-center px-4 pb-16">{children}</div>
      <footer className="flex justify-center gap-5 p-4 text-xs text-muted-foreground">
        {LEGAL_PAGES.map(({ title, href }) => (
          <Link key={href} href={href} className="underline-offset-4 hover:text-foreground hover:underline">
            {title}
          </Link>
        ))}
      </footer>
    </main>
  )
}
