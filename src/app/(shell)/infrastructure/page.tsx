import { OverviewView } from '@/apps/infrastructure/components/overview-view'
import { requireSession } from '@/auth/session'

export default async function InfrastructurePage() {
  await requireSession()
  return <OverviewView />
}
