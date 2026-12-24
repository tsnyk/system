import type { Metadata } from 'next'

import Link from '@/apps/immich/components/link'
import { ImmichPage } from '@/apps/immich/components/page'
import { ImmichProblem } from '@/apps/immich/components/problem'
import { personName } from '@/apps/immich/format'
import { personFaceSrc, personHref, thumbnailSrc } from '@/apps/immich/href'
import { getExplore, getPeople } from '@/apps/immich/server/service'
import { requireSession } from '@/auth/session'
import { CompassIcon } from '@/components/icons'
import { CardGrid, EmptyState, PageSection } from '@/components/shell/page'
import { Button } from '@/components/ui/button'

export const metadata: Metadata = { title: 'Explore' }

const PEOPLE_SHOWN = 12

export default async function ImmichExplorePage() {
  await requireSession()
  return (
    <ImmichPage
      title="Explore"
      description="The people and places that come up most in your photos."
    >
      <ExploreContent />
    </ImmichPage>
  )
}

async function ExploreContent() {
  const [explore, people] = await Promise.all([getExplore(), getPeople()])
  if (!explore.ok) return <ImmichProblem error={explore.error} retryHref="/-/immich/explore" />

  const places = explore.data.find((field) => field.fieldName === 'exifInfo.city')?.items ?? []
  const faces = people.ok
    ? people.data.people
        .filter((person) => !person.isHidden && person.name?.trim())
        .slice(0, PEOPLE_SHOWN)
    : []

  if (places.length === 0 && faces.length === 0) {
    return (
      <EmptyState
        icon={<CompassIcon />}
        title="Nothing to explore yet"
        description="Name people and let Immich read where photos were taken; they show up here."
      />
    )
  }

  return (
    <>
      {faces.length > 0 && (
        <PageSection
          title="People"
          actions={
            <Button variant="ghost" nativeButton={false} render={<Link href="/-/immich/people" />}>
              All people
            </Button>
          }
        >
          <ul className="-m-1 flex scroll-strip gap-4 p-1">
            {faces.map((person) => (
              <li key={person.id} className="shrink-0">
                <Link
                  href={personHref(person.id)}
                  className="flex w-24 flex-col items-center gap-2 rounded-[14px] p-1 text-center text-sm transition-colors duration-150 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- our own proxy */}
                  <img
                    src={personFaceSrc(person.id)}
                    alt=""
                    loading="lazy"
                    className="size-20 rounded-full bg-muted object-cover"
                  />
                  <span className="line-clamp-2">{personName(person.name)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </PageSection>
      )}

      {places.length > 0 && (
        <PageSection title="Places">
          <CardGrid list min="xs">
            {places.map(({ value, data }) => (
              <li key={value} className="min-w-0 animate-item">
                <Link
                  href={`/-/immich/search?${new URLSearchParams({ mode: 'filename', city: value })}`}
                  className="relative block aspect-square overflow-hidden rounded-[18px] bg-muted outline-none focus-visible:ring-3 focus-visible:ring-ring"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- our own proxy */}
                  <img
                    src={thumbnailSrc(data.id)}
                    alt=""
                    loading="lazy"
                    className="size-full object-cover"
                  />
                  <span className="absolute inset-0 bg-linear-to-t from-black/70 via-black/10 to-transparent transition-colors duration-150 hover:bg-black/10" />
                  <span className="absolute inset-x-3 bottom-3 truncate type-card-title text-white">
                    {value}
                  </span>
                </Link>
              </li>
            ))}
          </CardGrid>
        </PageSection>
      )}
    </>
  )
}
