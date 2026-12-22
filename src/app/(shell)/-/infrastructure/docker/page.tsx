import type { Metadata } from 'next'

import { DockerView } from '@/apps/infrastructure/components/docker-view'
import { requireSession } from '@/auth/session'

export const metadata: Metadata = { title: 'Docker' }

export default async function DockerPage() {
  await requireSession()
  return <DockerView />
}
