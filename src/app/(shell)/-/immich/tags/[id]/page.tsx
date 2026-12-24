import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { ImmichPage } from '@/apps/immich/components/page'
import { ImmichProblem } from '@/apps/immich/components/problem'
import { TagActions } from '@/apps/immich/components/tag-actions'
import { Timeline } from '@/apps/immich/components/timeline/timeline'
import { IMMICH_PATH } from '@/apps/immich/href'
import { getTags } from '@/apps/immich/server/library'
import { requireSession } from '@/auth/session'
import { CrumbLabel } from '@/components/shell/crumbs'

export const metadata: Metadata = { title: 'Tag' }

export default async function ImmichTagPage({ params }: { params: Promise<{ id: string }> }) {
  await requireSession()
  const { id } = await params
  const href = `${IMMICH_PATH}/tags/${id}`
  const tags = await getTags()
  if (!tags.ok) {
    return (
      <ImmichPage title="Tag">
        <CrumbLabel href={href} label="Tag" />
        <ImmichProblem error={tags.error} retryHref={href} />
      </ImmichPage>
    )
  }
  const tag = tags.data.find((item) => item.id === id)
  if (!tag) notFound()
  const inside = tags.data.filter((other) => other.value.startsWith(`${tag.value}/`)).length
  return (
    <ImmichPage
      wide
      title={tag.name}
      description={
        inside > 0
          ? `${tag.value}, with the photos of the tags inside it.`
          : tag.value === tag.name
            ? undefined
            : tag.value
      }
      actions={<TagActions tag={tag} inside={inside} leave />}
    >
      <CrumbLabel href={href} label={tag.name} />
      <Timeline
        mode="search"
        filter={{ tagId: tag.id }}
        empty={{
          title: 'No photos with this tag',
          description: 'Choose photos in the timeline and press Add tags.',
        }}
      />
    </ImmichPage>
  )
}
