import type { Metadata } from 'next'
import type React from 'react'

import { requireSession } from '@/auth/session'

export const metadata: Metadata = {
  title: { default: 'Infrastructure', template: '%s · Infrastructure' },
}

export default async function InfrastructureLayout({ children }: { children: React.ReactNode }) {
  await requireSession()
  return children
}
