import type { Metadata } from 'next'
import type React from 'react'

import { requireSession } from '@/auth/session'

export const metadata: Metadata = { title: { default: 'Finance', template: '%s · Finance' } }

export default async function FinanceLayout({ children }: { children: React.ReactNode }) {
  await requireSession()
  return children
}
