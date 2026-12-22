import type { Metadata } from 'next'
import type React from 'react'

import { requireSession } from '@/auth/session'

export const metadata: Metadata = { title: { default: 'Devices', template: '%s · Devices' } }

export default async function DevicesLayout({ children }: { children: React.ReactNode }) {
  await requireSession()
  return children
}
