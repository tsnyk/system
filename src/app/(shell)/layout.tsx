import { cookies } from 'next/headers'
import type React from 'react'

import { getBranding } from '@/apps/cms/admin/services/branding'
import { BrandIcon } from '@/apps/cms/components/brand-icon'
import { requireSession } from '@/auth/session'
import { AccountDialogProvider } from '@/components/account-dialog'
import { ShellBackdrop } from '@/components/shell/backdrop'
import { ShellSidebar } from '@/components/shell/shell-sidebar'
import { Topbar } from '@/components/shell/topbar'
import { MotionPreferences } from '@/components/motion-preferences'
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar'
import { getSystemBranding } from '@/system/branding'

/**
 * Sidebar and top bar around the dashboard and every app. It stays mounted while moving between
 * apps, so the sidebar can slide from one menu to the other.
 *
 * Desktop: a floating glass sidebar inset 12px from the edges and one floating glass header pill;
 * the page itself is centred up to 1280px (PageContainer). Phones: the sidebar is a sheet.
 * ShellBackdrop sets the open app's accent hue and draws its motif behind everything.
 */
export default async function ShellLayout({ children }: { children: React.ReactNode }) {
  await requireSession()
  const [branding, system, cookieStore] = await Promise.all([
    getBranding(),
    getSystemBranding(),
    cookies(),
  ])
  const sidebarOpen = cookieStore.get('sidebar_state')?.value !== 'false'

  return (
    <AccountDialogProvider>
      <SidebarProvider defaultOpen={sidebarOpen}>
        <ShellSidebar
          system={{ name: system.name, iconUrl: system.iconUrl }}
          brands={{
            cms: {
              name: branding.name,
              tagline: branding.tagline,
              icon: <BrandIcon src={branding.icon?.thumbnailUrl ?? branding.icon?.url ?? null} />,
            },
          }}
        />
        <ShellBackdrop />
        {/* Clear of the home indicator, and of the notch in landscape: from md the sidebar is on
            the left and keeps that side clear itself. */}
        <SidebarInset className="min-w-0 bg-transparent pr-(--safe-right) pb-(--safe-bottom) max-md:pl-(--safe-left)">
          <Topbar />
          <div className="flex min-w-0 flex-1 flex-col">
            <MotionPreferences>{children}</MotionPreferences>
          </div>
        </SidebarInset>
      </SidebarProvider>
    </AccountDialogProvider>
  )
}
