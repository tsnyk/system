import { cookies } from 'next/headers'
import type React from 'react'

import { getBranding } from '@/apps/cms/admin/services/branding'
import { BrandIcon } from '@/apps/cms/components/brand-icon'
import { requireSession } from '@/auth/session'
import { AccountDialogProvider } from '@/components/account-dialog'
import { ShellSidebar } from '@/components/shell/shell-sidebar'
import { Topbar } from '@/components/shell/topbar'
import { MotionPreferences } from '@/components/motion-preferences'
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar'

/**
 * Sidebar and top bar around the dashboard and every app. It stays mounted while moving between
 * apps, so the sidebar can slide from one menu to the other.
 */
export default async function ShellLayout({ children }: { children: React.ReactNode }) {
  await requireSession()
  const [branding, cookieStore] = await Promise.all([getBranding(), cookies()])
  const sidebarOpen = cookieStore.get('sidebar_state')?.value !== 'false'

  return (
    <AccountDialogProvider>
      <SidebarProvider defaultOpen={sidebarOpen}>
        <ShellSidebar
          brands={{
            cms: {
              name: branding.name,
              tagline: branding.tagline,
              icon: <BrandIcon src={branding.icon?.thumbnailUrl ?? branding.icon?.url ?? null} />,
            },
          }}
        />
        <SidebarInset className="min-w-0">
          <Topbar />
          <div className="flex flex-1 flex-col"><MotionPreferences>{children}</MotionPreferences></div>
        </SidebarInset>
      </SidebarProvider>
    </AccountDialogProvider>
  )
}
