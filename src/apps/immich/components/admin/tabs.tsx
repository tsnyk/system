'use client'

import { useSelectedLayoutSegments } from 'next/navigation'

import { CrumbTrail } from '@/components/shell/crumbs'

import { IMMICH_PATH } from '../../href'
import { LinkTabs } from '../link-tabs'

const HREF = `${IMMICH_PATH}/admin`
const TABS = [
  { value: 'overview', title: 'Overview', href: HREF },
  { value: 'users', title: 'Users', href: `${HREF}/users` },
  { value: 'jobs', title: 'Jobs', href: `${HREF}/jobs` },
  { value: 'libraries', title: 'Libraries', href: `${HREF}/libraries` },
  { value: 'backups', title: 'Backups', href: `${HREF}/backups` },
  { value: 'settings', title: 'Settings', href: `${HREF}/settings` },
]

/**
 * The tabs of administration and their breadcrumbs. Both follow the address and stay mounted, so
 * they go from one tab straight to the next. `groups` names the pages below Settings.
 */
export function AdminTabs({ groups }: { groups: Record<string, string> }) {
  const [segment = 'overview', below] = useSelectedLayoutSegments()
  const tab = TABS.find(({ value }) => value === segment) ?? TABS[0]
  const group = tab.value === 'settings' && below ? groups[below] : undefined
  return (
    <>
      <LinkTabs label="Administration" current={tab.value} tabs={TABS} />
      <CrumbTrail
        crumbs={[
          ...(tab === TABS[0] ? [] : [{ label: tab.title, href: tab.href }]),
          ...(group ? [{ label: group, href: `${tab.href}/${below}` }] : []),
        ]}
      />
    </>
  )
}
