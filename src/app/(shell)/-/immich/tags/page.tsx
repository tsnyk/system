import type { Metadata } from 'next'

import Link from '@/apps/immich/components/link'
import { ImmichPage } from '@/apps/immich/components/page'
import { Rows } from '@/apps/immich/components/panel'
import { ImmichProblem } from '@/apps/immich/components/problem'
import { NewTag, TagActions } from '@/apps/immich/components/tag-actions'
import { IMMICH_PATH } from '@/apps/immich/href'
import { getTags } from '@/apps/immich/server/library'
import { requireSession } from '@/auth/session'
import { TagIcon } from '@/components/icons'
import { EmptyState } from '@/components/shell/page'

export const metadata: Metadata = { title: 'Tags' }

export default async function ImmichTagsPage() {
  await requireSession()
  return (
    <ImmichPage title="Tags" description="Your own labels for photos." actions={<NewTag />}>
      <TagTree />
    </ImmichPage>
  )
}

async function TagTree() {
  const tags = await getTags()
  if (!tags.ok) return <ImmichProblem error={tags.error} retryHref={`${IMMICH_PATH}/tags`} />
  if (tags.data.length === 0) {
    return (
      <EmptyState
        icon={<TagIcon />}
        title="No tags yet"
        description="Make one here, or choose photos and press Add tags."
      />
    )
  }
  return (
    <Rows>
      {tags.data.map((tag) => {
        const depth = tag.value.split('/').length - 1
        const inside = tags.data.filter((other) => other.value.startsWith(`${tag.value}/`)).length
        return (
          <li
            key={tag.id}
            className="flex min-h-14 items-center gap-1 pr-2"
            style={{ paddingLeft: `${1 + Math.min(depth, 5) * 1.25}rem` }}
          >
            <Link
              href={`${IMMICH_PATH}/tags/${tag.id}`}
              className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-lg font-medium outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring"
            >
              <TagIcon
                className="size-5 shrink-0 text-muted-foreground"
                style={tag.color ? { color: tag.color } : undefined}
              />
              <span className="truncate">
                {depth > 0 && <span className="sr-only">{tag.value}: </span>}
                {tag.name}
              </span>
            </Link>
            <NewTag parent={tag} />
            <TagActions tag={tag} inside={inside} />
          </li>
        )
      })}
    </Rows>
  )
}
