import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { ImmichPage } from '@/apps/immich/components/page'
import { userName } from '@/apps/immich/components/panel'
import { ImmichProblem } from '@/apps/immich/components/problem'
import { Timeline } from '@/apps/immich/components/timeline/timeline'
import { IMMICH_PATH } from '@/apps/immich/href'
import { getPartners } from '@/apps/immich/server/partners'
import { requireSession } from '@/auth/session'
import { CrumbLabel } from '@/components/shell/crumbs'

export const metadata: Metadata = { title: 'Partner' }

/** The photos of someone who shares theirs with you. */
export default async function ImmichPartnerPage({ params }: { params: Promise<{ id: string }> }) {
  await requireSession()
  const { id } = await params
  const href = `${IMMICH_PATH}/sharing/${id}`
  const partners = await getPartners('shared-with')
  if (!partners.ok) {
    return (
      <ImmichPage title="Partner">
        <CrumbLabel href={href} label="Partner" />
        <ImmichProblem error={partners.error} retryHref={href} />
      </ImmichPage>
    )
  }
  const partner = partners.data.find((user) => user.id === id)
  if (!partner) notFound()
  return (
    <ImmichPage wide title={userName(partner)} description="Photos this partner shares with you.">
      <CrumbLabel href={href} label={userName(partner)} />
      <Timeline
        mode="timeline"
        filter={{ partnerId: partner.id }}
        empty={{
          title: 'No photos yet',
          description: 'This partner has nothing in their timeline.',
        }}
      />
    </ImmichPage>
  )
}
