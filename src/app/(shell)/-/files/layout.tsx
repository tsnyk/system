import type { Metadata } from 'next'
import type React from 'react'

import { requireSession } from '@/auth/session'

export const metadata: Metadata = { title: { default: 'Explorer', template: '%s · Explorer' } }

export default async function FilesLayout({ children }: { children: React.ReactNode }) {
  await requireSession()
  return children
}
