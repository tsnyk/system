import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { getSettings } from '@/apps/immich/admin'
import { groupOf, type SettingGroup } from '@/apps/immich/admin-settings'
import { AdminPage } from '@/apps/immich/components/admin-page'
import { AdminSettings } from '@/apps/immich/components/admin-settings-form'
import { ImmichProblem } from '@/apps/immich/components/problem'
import { IMMICH_PATH } from '@/apps/immich/href'
import { getFeatures } from '@/apps/immich/server'
import { requireSession } from '@/auth/session'
import { FormLayout, PageSection } from '@/components/shell/page'

export const metadata: Metadata = { title: 'Settings of Immich' }

export default async function ImmichSettingGroupPage({
  params,
}: {
  params: Promise<{ group: string }>
}) {
  await requireSession()
  const group = groupOf((await params).group)
  if (!group) notFound()
  return (
    <AdminPage
      current="settings"
      below={{ label: group.title, href: `${IMMICH_PATH}/admin/settings/${group.id}` }}
      description="How the server works, for everyone who uses it."
      content={() => <Group group={group} />}
    />
  )
}

async function Group({ group }: { group: SettingGroup }) {
  const href = `${IMMICH_PATH}/admin/settings/${group.id}`
  const [values, features] = await Promise.all([getSettings(group.id), getFeatures()])
  if (!values) notFound()
  if (!values.ok) return <ImmichProblem error={values.error} retryHref={href} />
  // Immich then reads its settings from a file and refuses to save others.
  const locked = features.ok && features.data.configFile === true
  return (
    <FormLayout>
      <PageSection title={group.title} description={group.description}>
        <AdminSettings
          key={JSON.stringify(values.data)}
          groupId={group.id}
          values={values.data}
          locked={locked}
        />
      </PageSection>
    </FormLayout>
  )
}
