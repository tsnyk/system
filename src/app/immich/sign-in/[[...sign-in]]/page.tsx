import { SignIn } from '@clerk/nextjs'
import type { Metadata } from 'next'

import { APPS } from '@/apps/registry'
import { AppMark, PageAccent } from '@/components/shell/app-mark'
import { IMMICH_FULL_PATH, IMMICH_SIGN_IN_PATH } from '@/lib/paths'
import { cn } from '@/lib/utils'

export const metadata: Metadata = { title: 'Sign in' }

const app = APPS.find(({ slug }) => slug === 'immich')!

/** Its own sign-in for the same reason as Bookcheck's: the installed app must not leave its scope. */
export default function ImmichSignInPage() {
  return (
    <main
      className={cn(
        'flex min-h-dvh flex-col items-center justify-center gap-6',
        'pt-[calc(var(--safe-top)+1.5rem)] pr-[calc(var(--safe-right)+1rem)]',
        'pb-[calc(var(--safe-bottom)+1.5rem)] pl-[calc(var(--safe-left)+1rem)]',
      )}
    >
      <PageAccent accent={app.accentHue} />
      <div className="flex max-w-full animate-page flex-col items-center gap-3">
        <AppMark app={app} tone="solid" className="size-18 rounded-3xl [&>svg]:size-10" />
        <h1 className="text-2xl font-semibold tracking-tight">{app.name}</h1>
      </div>
      <SignIn
        routing="path"
        path={IMMICH_SIGN_IN_PATH}
        fallbackRedirectUrl={IMMICH_FULL_PATH}
        withSignUp={false}
        appearance={{
          elements: {
            // Important: Clerk's own widths win otherwise, and the card sticks out on phones.
            rootBox: 'w-full! max-w-sm!',
            cardBox: 'w-full! max-w-none! rounded-3xl! shadow-xl! ring-1 ring-foreground/8',
          },
        }}
      />
    </main>
  )
}
