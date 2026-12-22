import type { Metadata } from 'next'
import type React from 'react'

import { requireAdminPage } from '@/apps/cms/admin/context'
import { getBranding } from '@/apps/cms/admin/services/branding'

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
  await requireAdminPage()
  return children
}
