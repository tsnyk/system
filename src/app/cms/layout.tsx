import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import type React from 'react'

import { requireAdminPage } from '@/apps/cms/admin/context'
import { getBranding } from '@/apps/cms/admin/services/branding'
import { AccountDialogProvider } from '@/components/account-dialog'
import { AppSidebar } from '@/apps/cms/components/admin/app-sidebar'
import { Topbar } from '@/apps/cms/components/admin/topbar'
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar'

/** Name and favicon set under CMS → Customization apply to the CMS section only. */
export async function generateMetadata(): Promise<Metadata> {
  const { name, favicon } = await getBranding()
  return {
    title: { default: name, template: `%s · ${name}` },
    icons: favicon?.url ? { icon: { url: favicon.url, type: favicon.mimeType } } : undefined,
  }
}

export default async function CmsLayout({ children }: { children: React.ReactNode }) {
  // Server-side gate for every admin page (the proxy redirects earlier, this is authoritative).
  const { user } = await requireAdminPage()
  const branding = await getBranding()
  const sidebarOpen = (await cookies()).get('sidebar_state')?.value !== 'false'

  return (
    <AccountDialogProvider>
      <SidebarProvider defaultOpen={sidebarOpen}>
        <AppSidebar
          user={{ name: user.name || 'Admin', email: user.email || '' }}
          branding={{
            name: branding.name,
            tagline: branding.tagline,
            iconSrc: branding.icon?.thumbnailUrl ?? branding.icon?.url ?? null,
          }}
        />
        <SidebarInset className="min-w-0">
          <Topbar />
          <div className="flex flex-1 flex-col">{children}</div>
        </SidebarInset>
      </SidebarProvider>
    </AccountDialogProvider>
  )
}
