import { ClerkProvider } from '@clerk/nextjs'
import { shadcn } from '@clerk/ui/themes'
import { GeistMono } from 'geist/font/mono'
import type { Metadata, Viewport } from 'next'
import { IBM_Plex_Sans_Thai, Poppins } from 'next/font/google'
import { headers } from 'next/headers'
import type React from 'react'

import { LiquidGlass } from '@/components/liquid-glass'
import { PageAccent } from '@/components/shell/app-mark'
import { ThemeProvider } from '@/components/theme-provider'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { getClerkProviderProps } from '@/auth/clerk'
import { isStatusHost } from '@/lib/status-host'
import { cn } from '@/lib/utils'
import { getSystemBranding } from '@/system/branding'

import './globals.css'

const poppins = Poppins({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-poppins',
})

// Poppins has no Thai letters. Browsers download this one only when a page contains Thai.
const thai = IBM_Plex_Sans_Thai({
  subsets: ['thai'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-thai',
  preload: false,
})

// Clerk keys are read from the runtime environment, so never prerender.
export const dynamic = 'force-dynamic'

export async function generateMetadata(): Promise<Metadata> {
  const { name, iconUrl, faviconUrl } = await getSystemBranding()
  return {
    title: { default: name, template: `%s · ${name}` },
    applicationName: name,
    appleWebApp: { title: name },
    robots: { index: false, follow: false },
    icons: { icon: faviconUrl ?? '/favicon.svg', ...(iconUrl && { apple: iconUrl }) },
  }
}

export const viewport: Viewport = {
  // iPhone app: without it the page starts below the status bar but is as tall as the screen, so the
  // difference scrolls and moves the header and open sheets. Everything that
  // touches an edge adds the --safe-* insets (globals.css).
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f7f7f9' },
    { media: '(prefers-color-scheme: dark)', color: '#0e0e11' },
  ],
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { accent, accentChosen } = await getSystemBranding()
  const page = (
    <html
      lang="en"
      suppressHydrationWarning
      className={cn(poppins.variable, thai.variable, GeistMono.variable)}
    >
      <body className="min-h-dvh bg-background font-sans text-foreground antialiased">
        {/* First in the body: after globals.css, before the shell's own, which has the app's accent. */}
        <PageAccent accent={accent} forApps={accentChosen} />
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <LiquidGlass />
          <TooltipProvider>{children}</TooltipProvider>
          {/* At the top, below the floating header: at the bottom they cover the buttons of forms. */}
          <Toaster
            position="top-center"
            offset={{ top: 'calc(var(--safe-top) + 80px)' }}
            mobileOffset={{ top: 'calc(var(--safe-top) + 72px)' }}
          />
        </ThemeProvider>
      </body>
    </html>
  )
  // Clerk's keys work only on the main domain, and the status page needs no sign-in.
  if (isStatusHost(await headers())) return page
  return (
    <ClerkProvider {...getClerkProviderProps()} appearance={{ theme: shadcn }}>
      {page}
    </ClerkProvider>
  )
}
