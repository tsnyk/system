import type { Metadata } from 'next'

import { LinkTabs } from '@/apps/immich/components/link-tabs'
import { ImmichPage } from '@/apps/immich/components/page'
import { PeopleView } from '@/apps/immich/components/people-view'
import { ImmichProblem } from '@/apps/immich/components/problem'
import { TabContent } from '@/apps/immich/components/tab-content'
import { formatCount } from '@/apps/immich/format'
import { getPeople } from '@/apps/immich/server/service'
import { requireSession } from '@/auth/session'
import { EyeOffIcon, UsersIcon } from '@/components/icons'
import { EmptyState } from '@/components/shell/page'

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
      <TabContent tab={hidden ? 'hidden' : 'shown'}>
        {people.length === 0 ? (
          <EmptyState
            icon={hidden ? <EyeOffIcon /> : <UsersIcon />}
            title={hidden ? 'Nobody is hidden' : 'No people yet'}
            description={
              hidden
                ? 'People you hide are listed here.'
                : 'Immich finds faces after it has looked at your photos. Check face recognition in Immich’s jobs.'
            }
          />
        ) : (
          <PeopleView people={people} hidden={hidden} />
        )}
      </TabContent>
    </>
  )
}
