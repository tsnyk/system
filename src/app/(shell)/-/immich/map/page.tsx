import type { Metadata } from 'next'

import { PhotoMap } from '@/apps/immich/components/map'
import { ImmichPage } from '@/apps/immich/components/page'
import { ImmichProblem } from '@/apps/immich/components/problem'
import { IMMICH_PATH } from '@/apps/immich/href'
import { getPartners } from '@/apps/immich/server/partners'
import { getFeatures } from '@/apps/immich/server/cached'
import { getServerConfig } from '@/apps/immich/server/shared-links'
import { requireSession } from '@/auth/session'
import { MapPinIcon } from '@/components/icons'
import { EmptyState } from '@/components/shell/page'

export const metadata: Metadata = { title: 'Map' }

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

/** `?lat=…&lon=…` opens the map there. */
export default async function ImmichMapPage({ searchParams }: Props) {
  await requireSession()
  const params = await searchParams
  const lat = Number(params.lat ?? NaN)
  const lon = Number(params.lon ?? NaN)
  const start = Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null
  return (
    <ImmichPage wide title="Map" description="Where your photos were taken.">
      <MapContent start={start} />
    </ImmichPage>
  )
}

async function MapContent({ start }: { start: { lat: number; lon: number } | null }) {
  const [config, features, partners] = await Promise.all([
    getServerConfig(),
    getFeatures(),
    getPartners('shared-with'),
  ])
  if (!config.ok) {
    return <ImmichProblem error={config.error} retryHref={`${IMMICH_PATH}/map`} />
  }
  if (features.ok && !features.data.map) {
    return (
      <EmptyState
        icon={<MapPinIcon />}
        title="The map is turned off"
        description="An administrator can turn it on in Immich’s settings, under Map."
      />
    )
  }
  return (
    <PhotoMap
      lightStyle={config.data.mapLightStyleUrl}
      darkStyle={config.data.mapDarkStyleUrl}
      partners={partners.ok && partners.data.length > 0}
      start={start}
    />
  )
}
