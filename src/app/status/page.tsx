import { StatusView } from '@/apps/status/components/status-view'
import { publicStatusOrNull } from '@/apps/status/public-status'

export default async function PublicStatusPage() {
  return <StatusView initial={await publicStatusOrNull()} />
}
