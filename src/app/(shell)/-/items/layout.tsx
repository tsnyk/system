import type { Metadata } from 'next'
import type React from 'react'

import { requireSession } from '@/auth/session'

export const metadata: Metadata = { title: { default: 'Items', template: '%s · Items' } }

export default async function ItemsLayout({ children }: { children: React.ReactNode }) {
  await requireSession()
  return children
}
