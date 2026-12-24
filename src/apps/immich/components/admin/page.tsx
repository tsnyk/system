import type React from 'react'

import { ShieldAlertIcon } from '@/components/icons'
import { EmptyState } from '@/components/shell/page'

import { immichConfig } from '../../client'
import { IMMICH_PATH } from '../../href'
import { getUser } from '../../server/cached'
import { ImmichProblem } from '../problem'
import { TabFade } from '../tab-content'

/**
 * One tab of administration, below the title and the tabs of admin/layout.tsx: a line with what it
 * is and its actions, then the content. Both are only made for administrators, and this is where
 * that is checked: on every page, as the layout does not run again for each.
 */
export async function AdminPage({
  path = '',
  description,
  actions,
  content,
}: {
  /** The address below /-/immich/admin, for trying again. */
  path?: string
  description: string
  actions?: React.ReactNode
  /** Called only when the key belongs to an administrator. */
  content: () => React.ReactNode
}) {
  // Without a key the layout shows how to connect Immich.
  if (!immichConfig()) return null
  const me = await getUser()
  const allowed = me.ok && me.data.isAdmin === true
  return (
    <TabFade>
      {!me.ok ? (
        <ImmichProblem error={me.error} retryHref={`${IMMICH_PATH}/admin${path}`} />
      ) : allowed ? (
        <>
          {/* As high as a button, so the content starts at the same height with and without one. */}
          <div className="flex min-h-10 flex-wrap items-center justify-between gap-x-4 gap-y-3">
            <p className="min-w-0 text-pretty text-muted-foreground">{description}</p>
            {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
          </div>
          {content()}
        </>
      ) : (
        <EmptyState
          icon={<ShieldAlertIcon />}
          title="Only for administrators"
          description="The API key of this system belongs to an account of Immich that is not an administrator."
        />
      )}
    </TabFade>
  )
}
