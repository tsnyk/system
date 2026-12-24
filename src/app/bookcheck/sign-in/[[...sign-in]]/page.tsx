import { SignIn } from '@clerk/nextjs'
import type { Metadata } from 'next'

import { BookcheckTitle } from '@/apps/books/components/bookcheck-title'
import { SystemIcon } from '@/components/shell/system-brand'
import { BOOKCHECK_PATH, BOOKCHECK_SIGN_IN_PATH } from '@/lib/paths'
import { cn } from '@/lib/utils'
import { getSystemBranding } from '@/system/branding'

export const metadata: Metadata = { title: 'Sign in' }

/**
 * Bookcheck's own sign-in, the same as the system's in (auth). An app on an iPhone's home screen
 * does not share Safari's cookies, so people sign in there once more, without leaving its scope.
 */
export default async function BookcheckSignInPage() {
  const { name, iconUrl } = await getSystemBranding()
  return (
    <main
      className={cn(
        'flex min-h-dvh flex-col items-center justify-center gap-6',
        'pt-[calc(var(--safe-top)+1.5rem)] pr-[calc(var(--safe-right)+1rem)]',
        'pb-[calc(var(--safe-bottom)+1.5rem)] pl-[calc(var(--safe-left)+1rem)]',
      )}
    >
      <div className="flex max-w-full animate-page flex-col items-center gap-3">
        <SystemIcon src={iconUrl} className="size-18 rounded-3xl" />
        <BookcheckTitle name={name} className="max-w-full text-2xl font-semibold tracking-tight" />
      </div>
      <SignIn
        routing="path"
        path={BOOKCHECK_SIGN_IN_PATH}
        fallbackRedirectUrl={BOOKCHECK_PATH}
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
