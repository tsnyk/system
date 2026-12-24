import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { Facts } from '@/apps/immich/components/facts'
import { ImmichPage } from '@/apps/immich/components/page'
import { PersonActions } from '@/apps/immich/components/person-actions'
import { ImmichProblem } from '@/apps/immich/components/problem'
import { Timeline } from '@/apps/immich/components/timeline/timeline'
import { formatCount, personName, shortDateLabel } from '@/apps/immich/format'
import { personFaceSrc } from '@/apps/immich/href'
import { getPerson, getPersonStatistics } from '@/apps/immich/server/service'
import { requireSession } from '@/auth/session'
import { CalendarIcon, EyeOffIcon, ImagesIcon } from '@/components/icons'
import { CrumbLabel } from '@/components/shell/crumbs'

type Props = { params: Promise<{ id: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const person = await getPerson((await params).id)
  return { title: person.ok ? personName(person.data.name) : 'Person' }
}

export default async function ImmichPersonPage({ params }: Props) {
  await requireSession()
  const { id } = await params
  const [result, stats] = await Promise.all([getPerson(id), getPersonStatistics(id)])
  if (!result.ok && result.error.kind === 'not-found') notFound()

  if (!result.ok) {
    return (
      <ImmichPage title="Person">
        <CrumbLabel href={`/-/immich/people/${id}`} label="Person" />
        <ImmichProblem error={result.error} retryHref={`/-/immich/people/${id}`} />
      </ImmichPage>
    )
  }

  const person = result.data
  const born = shortDateLabel(person.birthDate)
  return (
    <ImmichPage
      wide
      title={
        <span className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- our own proxy */}
          <img
            src={personFaceSrc(person.id, person.updatedAt)}
            alt=""
            className="size-12 rounded-full bg-muted object-cover"
          />
          <span className="min-w-0 break-words">{personName(person.name)}</span>
        </span>
      }
      description="Every photo and video this person is in."
      actions={<PersonActions person={person} />}
    >
      <CrumbLabel href={`/-/immich/people/${id}`} label={person.name?.trim() || 'Person'} />
      <Facts
        items={[
          {
            icon: ImagesIcon,
            label: 'Photos and videos',
            value: stats.ok ? formatCount(stats.data.assets, 'item') : '—',
          },
          ...(born ? [{ icon: CalendarIcon, label: 'Born', value: born }] : []),
          ...(person.isHidden
            ? [{ icon: EyeOffIcon, label: 'In the people list', value: 'Hidden' }]
            : []),
        ]}
      />
      <Timeline
        mode="person"
        filter={{ personId: person.id, visibility: 'timeline' }}
        context={{ person: { id: person.id, name: personName(person.name) } }}
        empty={{
          title: 'No photos of this person',
          description: 'Immich has not matched any photos to this face.',
        }}
      />
    </ImmichPage>
  )
}
