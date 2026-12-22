import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import type React from 'react'

import { ImmichViewProvider } from '@/apps/immich/components/view-context'
import { parseView, VIEW_COOKIE } from '@/apps/immich/view'
import { requireSession } from '@/auth/session'

export const metadata: Metadata = { title: { default: 'Immich', template: '%s · Immich' } }

export default async function ImmichLayout({ children }: { children: React.ReactNode }) {
  await requireSession()
  const view = parseView((await cookies()).get(VIEW_COOKIE)?.value)
  return <ImmichViewProvider view={view}>{children}</ImmichViewProvider>
}
