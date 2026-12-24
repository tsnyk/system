import type { Metadata } from 'next'

import { ApiKeysSection } from '@/apps/immich/components/account/api-keys'
import { PreferencesSections } from '@/apps/immich/components/account/preferences'
import { ProfileSection, UsageSection } from '@/apps/immich/components/account/profile'
import { PasswordSection, SessionsSection } from '@/apps/immich/components/account/sign-in'
import { ImmichPage } from '@/apps/immich/components/page'
import { ImmichProblem } from '@/apps/immich/components/problem'
import { serverInfo } from '@/apps/immich/server/reads'
import {
  getApiKeys,
  getMe,
  getOwnApiKey,
  getPreferences,
  getSessions,
} from '@/apps/immich/server/service'
import { requireSession } from '@/auth/session'
import { FormLayout, PageSection } from '@/components/shell/page'

export const metadata: Metadata = { title: 'Account' }

const HREF = '/-/immich/account'

export default async function ImmichAccountPage() {
  await requireSession()
  return (
    <ImmichPage title="Account" description="Your account in Immich, whose photos these are.">
      <Account />
    </ImmichPage>
  )
}

/** Each part stands alone: a key that may not do one thing still shows the others. */
async function Account() {
  const [me, preferences, keys, own, sessions, server] = await Promise.all([
    getMe(),
    getPreferences(),
    getApiKeys(),
    getOwnApiKey(),
    getSessions(),
    serverInfo(),
  ])
  if (!me.ok) return <ImmichProblem error={me.error} retryHref={HREF} />
  const features = server.ok ? server.data.features : null

  return (
    <FormLayout>
      <ProfileSection key={me.data.profileChangedAt} user={me.data} />
      <UsageSection user={me.data} />
      {preferences.ok ? (
        <PreferencesSections preferences={preferences.data} email={features?.email ?? false} />
      ) : (
        <Missing title="Preferences" error={preferences.error} />
      )}
      {keys.ok ? (
        <ApiKeysSection keys={keys.data} ownId={own.ok ? own.data.id : null} />
      ) : (
        <Missing title="API keys" error={keys.error} />
      )}
      {sessions.ok ? (
        <SessionsSection sessions={sessions.data} />
      ) : (
        <Missing title="Signed-in devices" error={sessions.error} />
      )}
      {features?.passwordLogin !== false && <PasswordSection />}
    </FormLayout>
  )
}

function Missing({
  title,
  error,
}: {
  title: string
  error: Parameters<typeof ImmichProblem>[0]['error']
}) {
  return (
    <PageSection title={title}>
      <ImmichProblem error={error} retryHref={HREF} />
    </PageSection>
  )
}
