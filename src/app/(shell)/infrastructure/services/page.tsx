import type { Metadata } from 'next'

import { ServicesView } from '@/apps/infrastructure/components/services-view'
import { requireSession } from '@/auth/session'

export const metadata: Metadata = { title: 'Services' }

export default async function ServicesPage() {
  await requireSession()
  return <ServicesView />
}
