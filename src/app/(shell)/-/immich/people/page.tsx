import type { Metadata } from 'next'
import Link from 'next/link'

import { LinkTabs } from '@/apps/immich/components/link-tabs'
import { ImmichPage } from '@/apps/immich/components/page'
import { ImmichProblem } from '@/apps/immich/components/problem'
import { formatCount, personName } from '@/apps/immich/format'
import { personFaceSrc, personHref } from '@/apps/immich/href'
import { getPeople } from '@/apps/immich/service'
import type { Person } from '@/apps/immich/types'
import { requireSession } from '@/auth/session'
import { EyeOffIcon, HeartIcon, UsersIcon } from '@/components/icons'
import { CardGrid, EmptyState } from '@/components/shell/page'

export const metadata: Metadata = { title: 'People' }

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export default async function ImmichPeoplePage({ searchParams }: Props) {
  await requireSession()
  const hidden = (await searchParams).show === 'hidden'
  return (
    <ImmichPage title="People" description="Faces Immich found in your photos.">
      <PeopleList hidden={hidden} />
    </ImmichPage>
  )
}

async function PeopleList({ hidden }: { hidden: boolean }) {
  const result = await getPeople({ withHidden: hidden })
  if (!result.ok) return <ImmichProblem error={result.error} retryHref="/-/immich/people" />
  const people = result.data.people.filter((person) => person.isHidden === hidden)
  // Named people first, favorites before them.
  people.sort(
    (a, b) =>
      Number(b.isFavorite ?? false) - Number(a.isFavorite ?? false) ||
      Number(Boolean(b.name?.trim())) - Number(Boolean(a.name?.trim())),
  )

  return (
    <>
      <LinkTabs
        label="Which people"
        current={hidden ? 'hidden' : 'shown'}
        tabs={[
          {
            value: 'shown',
            title: formatCount(result.data.total - result.data.hidden, 'person', 'people'),
            href: '/-/immich/people',
          },
          {
            value: 'hidden',
            title: `${result.data.hidden.toLocaleString('en')} hidden`,
            href: '/-/immich/people?show=hidden',
          },
        ]}
      />
      {people.length === 0 ? (
        <EmptyState
          icon={hidden ? <EyeOffIcon /> : <UsersIcon />}
          title={hidden ? 'Nobody is hidden' : 'No people yet'}
          description={
            hidden
              ? 'People you hide in Immich are listed here.'
              : 'Immich finds faces after it has looked at your photos. Check face recognition in Immich’s jobs.'
          }
        />
      ) : (
        <CardGrid list min="xs">
          {people.map((person) => (
            <li key={person.id} className="min-w-0 animate-item">
              <PersonCard person={person} />
            </li>
          ))}
        </CardGrid>
      )}
    </>
  )
}

function PersonCard({ person }: { person: Person }) {
  const named = Boolean(person.name?.trim())
  return (
    <Link
      href={personHref(person.id)}
      className="flex flex-col items-center gap-3 rounded-[18px] bg-card p-4 text-center ring-1 ring-foreground/8 transition-colors duration-150 outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring dark:ring-foreground/10"
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- our own proxy */}
      <img
        src={personFaceSrc(person.id)}
        alt=""
        loading="lazy"
        className="aspect-square w-full max-w-28 rounded-full bg-muted object-cover"
      />
      <span className="flex max-w-full items-center gap-1">
        {person.isFavorite && (
          <HeartIcon className="size-4 shrink-0 fill-current text-primary" aria-label="Favorite" />
        )}
        <span
          className={named ? 'truncate type-card-title' : 'truncate text-sm text-muted-foreground'}
        >
          {personName(person.name)}
        </span>
      </span>
    </Link>
  )
}
