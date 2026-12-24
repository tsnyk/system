import type { Metadata } from 'next'

import { Duplicates } from '@/apps/immich/components/duplicates'
import { ImmichPage } from '@/apps/immich/components/page'
import { ImmichProblem } from '@/apps/immich/components/problem'
import { IMMICH_PATH } from '@/apps/immich/href'
import { getDuplicates } from '@/apps/immich/server/library'
import { getFeatures } from '@/apps/immich/server/cached'
import { requireSession } from '@/auth/session'
import { ImagesIcon } from '@/components/icons'
import { CrumbTrail } from '@/components/shell/crumbs'
import { EmptyState } from '@/components/shell/page'

export const metadata: Metadata = { title: 'Duplicates' }

export default async function ImmichDuplicatesPage() {
  await requireSession()
  return (
    <ImmichPage title="Duplicates" description="Photos that look the same.">
      <CrumbTrail crumbs={[{ label: 'Duplicates', href: `${IMMICH_PATH}/utilities/duplicates` }]} />
      <Groups />
    </ImmichPage>
  )
}

async function Groups() {
  const [groups, features] = await Promise.all([getDuplicates(), getFeatures()])
  const retryHref = `${IMMICH_PATH}/utilities/duplicates`
  if (!groups.ok) return <ImmichProblem error={groups.error} retryHref={retryHref} />
  if (!features.ok) return <ImmichProblem error={features.error} retryHref={retryHref} />
  const real = groups.data.filter((group) => group.assets.length > 1)
  if (real.length > 0) return <Duplicates groups={real} trash={features.data.trash} />
  return features.data.duplicateDetection ? (
    <EmptyState
      icon={<ImagesIcon />}
      title="No duplicates"
      description="Immich looks for them after each upload."
    />
  ) : (
    <EmptyState
      icon={<ImagesIcon />}
      title="Finding duplicates is turned off"
      description="It needs Immich’s machine learning, with duplicate detection turned on in its settings."
    />
  )
}
