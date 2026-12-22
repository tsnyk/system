import type { Metadata } from 'next'
import type React from 'react'

import { requireSession } from '@/auth/session'

export const metadata: Metadata = { title: { default: 'Books', template: '%s · Books' } }

export default async function BooksLayout({ children }: { children: React.ReactNode }) {
  await requireSession()
  return children
}
