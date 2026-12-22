import type { Metadata } from 'next'
import type React from 'react'

import { requireSession } from '@/auth/session'

export const metadata: Metadata = { title: { default: 'Immich', template: '%s · Immich' } }

export default async function ImmichLayout({ children }: { children: React.ReactNode }) {
  await requireSession()
  return children
}
