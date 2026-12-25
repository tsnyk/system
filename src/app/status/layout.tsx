import type { Metadata } from 'next'
import { headers } from 'next/headers'
import type React from 'react'

import { PublicBackdrop, publicFrameClassName, PublicHeader } from '@/components/shell/public-frame'
import { SystemBrand } from '@/components/shell/system-brand'
import { ThemeToggle } from '@/components/theme-toggle'
import { getEnv } from '@/lib/env'
import { STATUS_MANIFEST_PATH, STATUS_PATH } from '@/lib/paths'
import { isStatusHost } from '@/lib/status-host'
import { LEGAL_PAGES } from '@/legal/pages'
import { getSystemBranding } from '@/system/branding'

/** Not for search engines, like every page here (root layout). A shared link still has a preview. */
export async function generateMetadata(): Promise<Metadata> {
  const { name, iconUrl } = await getSystemBranding()
  const { PUBLIC_SERVER_URL, STATUS_URL } = getEnv()
  const title = `${name} · Status`
  const description = `What works right now at ${name}, and what does not.`
  return {
    metadataBase: new URL(isStatusHost(await headers()) ? STATUS_URL! : PUBLIC_SERVER_URL),
    title: { absolute: title },
    description,
    manifest: STATUS_MANIFEST_PATH,
    openGraph: {
      type: 'website',
      siteName: name,
      title,
      description,
      url: STATUS_URL ?? STATUS_PATH,
      ...(iconUrl && { images: [iconUrl] }),
    },
  }
}

/**
 * The frame of the other public pages, without anything that needs Clerk: this page also has an
 * address of its own (STATUS_URL). Links are plain ones, because from there they lead to another site.
 */
export default async function StatusLayout({ children }: { children: React.ReactNode }) {
  const main = isStatusHost(await headers()) ? getEnv().PUBLIC_SERVER_URL : ''
  return (
    <div className={publicFrameClassName}>
      <PublicBackdrop />
      <PublicHeader brand={<SystemBrand {...await getSystemBranding()} />} width="max-w-5xl" sticky>
        <ThemeToggle />
      </PublicHeader>
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-4 py-6 md:py-8">
        {children}
      </main>
      <footer className="mx-auto w-full max-w-5xl px-4 py-6 text-sm">
        <nav
          aria-label="About this system"
          className="flex flex-wrap gap-x-5 gap-y-2 border-t pt-6 text-muted-foreground"
        >
          {LEGAL_PAGES.map(({ title, href }) => (
            <a
              key={href}
              href={main + href}
              className="rounded-sm underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {title}
            </a>
          ))}
        </nav>
      </footer>
    </div>
  )
}
