import type React from 'react'

import { ShieldAlertIcon } from '@/components/icons'
import { CrumbTrail, type Crumb } from '@/components/shell/crumbs'
import { EmptyState } from '@/components/shell/page'

import { immichConfig } from '../client'
import { IMMICH_PATH } from '../href'
import { getUser } from '../server'
import { LinkTabs } from './link-tabs'
import { ImmichPage } from './page'
import { ImmichProblem } from './problem'

const HREF = `${IMMICH_PATH}/admin`
const TABS = [
  { value: 'overview', title: 'Overview', href: HREF },
  { value: 'users', title: 'Users', href: `${HREF}/users` },
  { value: 'jobs', title: 'Jobs', href: `${HREF}/jobs` },
  { value: 'libraries', title: 'Libraries', href: `${HREF}/libraries` },
  { value: 'backups', title: 'Backups', href: `${HREF}/backups` },
  { value: 'settings', title: 'Settings', href: `${HREF}/settings` },
]

/** The frame of the administration pages. The content is only made for administrators. */
export async function AdminPage({
  current,
  description,
  actions,
  below,
  content,
}: {
  current: string
  description: string
  actions?: React.ReactNode
  /** A page below the tab, for the breadcrumbs. */
  below?: Crumb
  /** Called only when the key belongs to an administrator. */
  content: () => React.ReactNode
}) {
  const tab = TABS.find(({ value }) => value === current)
  const me = immichConfig() ? await getUser() : null
  const allowed = me?.ok && me.data.isAdmin === true
  return (
    <ImmichPage
      title={current === 'overview' ? 'Administration' : tab?.title}
      description={description}
      actions={allowed ? actions : undefined}
    >
      {tab && current !== 'overview' && (
        <CrumbTrail crumbs={[{ label: tab.title, href: tab.href }, ...(below ? [below] : [])]} />
      )}
      {me && !me.ok ? (
        <ImmichProblem error={me.error} retryHref={tab?.href} />
      ) : allowed ? (
        <>
          <LinkTabs label="Administration" current={current} tabs={TABS} />
          {content()}
        </>
      ) : (
        <EmptyState
          icon={<ShieldAlertIcon />}
          title="Only for administrators"
          description="The API key of this system belongs to an account of Immich that is not an administrator."
        />
      )}
    </ImmichPage>
  )
}
