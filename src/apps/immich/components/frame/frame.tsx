import { cookies } from 'next/headers'
import { Suspense, type ReactNode } from 'react'

import { APPS } from '@/apps/registry'
import { AccountDialogProvider } from '@/components/shell/account-dialog'
import { PageAccent } from '@/components/shell/app-mark'
import { CustomBackground } from '@/components/shell/custom-background'
import { MotionPreferences } from '@/components/motion-preferences'
import { getSystemBackgrounds } from '@/system/branding'

import { immichConfig } from '../../client'
import { NAV_COOKIE } from '../../view'
import { SideNav } from './side-nav'
import { StorageUsed, UnreadMark } from './status'
import { TabBar } from './tab-bar'
import { TopBar } from './top-bar'
import { UpLink } from './up-link'

const { accentHue } = APPS.find((app) => app.slug === 'immich')!

/**
 * The full page at /immich: a bar at the top, a slim navigation at the side (tabs at the bottom of
 * a phone), and all the rest for the photos. It stays mounted while the pages change.
 *
 * `--bar-top` is where the page starts below the top bar, `--bar-bottom` the height of the tabs.
 * What sticks or floats on the pages uses them; their fallbacks are the dashboard's.
 */
export async function ImmichFrame({ children }: { children: ReactNode }) {
  const [backgrounds, cookieStore] = await Promise.all([getSystemBackgrounds(), cookies()])
  const connected = immichConfig() !== null
  return (
    <AccountDialogProvider>
      <PageAccent accent={accentHue} />
      <CustomBackground backgrounds={backgrounds} fallback={null} />
      {/* Calms the background, so that it does not compete with the photos. */}
      <div aria-hidden className="pointer-events-none fixed inset-0 -z-1 bg-background/70" />
      <div className="flex min-h-dvh flex-col [--bar-bottom:3.5rem] [--bar-top:4rem] md:[--bar-bottom:0rem] md:[--bar-top:4.5rem]">
        <TopBar
          unread={
            connected && (
              <Suspense>
                <UnreadMark />
              </Suspense>
            )
          }
        />
        <div className="flex min-w-0 flex-1">
          <SideNav
            defaultSlim={cookieStore.get(NAV_COOKIE)?.value === 'slim'}
            footer={
              connected && (
                <Suspense>
                  <StorageUsed />
                </Suspense>
              )
            }
          />
          <main className="flex min-w-0 flex-1 flex-col pr-(--safe-right) pb-[calc(var(--safe-bottom)+var(--bar-bottom))] max-md:pl-(--safe-left)">
            <UpLink />
            <MotionPreferences>{children}</MotionPreferences>
          </main>
        </div>
        <TabBar />
      </div>
    </AccountDialogProvider>
  )
}
