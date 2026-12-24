import type { Metadata } from 'next'

import { ImmichPage } from '@/apps/immich/components/page'
import { Timeline } from '@/apps/immich/components/timeline/timeline'
import { IMMICH_PATH } from '@/apps/immich/href'
import { requireSession } from '@/auth/session'
import { CrumbTrail } from '@/components/shell/crumbs'

export const metadata: Metadata = { title: 'Photos without a place' }

export default async function ImmichPlacesPage() {
  await requireSession()
  return (
    <ImmichPage
      wide
      title="Photos without a place"
      description="Choose photos, open the menu of the selection and set their place. They then appear on the map."
    >
      <CrumbTrail
        crumbs={[{ label: 'Photos without a place', href: `${IMMICH_PATH}/utilities/places` }]}
      />
      <Timeline
        mode="search"
        filter={{ hasCoordinates: false, visibility: 'timeline' }}
        empty={{ title: 'Every photo has a place', description: 'There is nothing to do here.' }}
      />
    </ImmichPage>
  )
}
