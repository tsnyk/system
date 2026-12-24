import type { Metadata } from 'next'
import type React from 'react'

import { requireSession } from '@/auth/session'

export const metadata: Metadata = { title: { default: 'Status', template: '%s · Status' } }

export default async function StatusLayout({ children }: { children: React.ReactNode }) {
  await requireSession()
  return children
}
