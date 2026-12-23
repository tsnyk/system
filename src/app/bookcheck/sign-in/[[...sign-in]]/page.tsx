import { SignIn } from '@clerk/nextjs'
import type { Metadata } from 'next'
import Image from 'next/image'

import { BOOKCHECK_PATH, BOOKCHECK_SIGN_IN_PATH } from '@/lib/paths'
import { cn } from '@/lib/utils'

export const metadata: Metadata = { title: 'Sign in' }

/**
 * Bookcheck's own sign-in, the same as the system's in (auth). An app on an iPhone's home screen
 * does not share Safari's cookies, so people sign in there once more, without leaving its scope.
 */
export default function BookcheckSignInPage() {
  return (
    <main
      className={cn(
        'flex min-h-dvh flex-col items-center justify-center gap-6',
        'pt-[calc(var(--safe-top)+1.5rem)] pr-[calc(var(--safe-right)+1rem)]',
        'pb-[calc(var(--safe-bottom)+1.5rem)] pl-[calc(var(--safe-left)+1rem)]',
      )}
    >
      <div className="flex animate-page flex-col items-center gap-3">
        <Image src={`${BOOKCHECK_PATH}/icons/icon.svg`} alt="" width={72} height={72} unoptimized priority />
        <h1 className="text-2xl font-semibold tracking-tight">Bookcheck</h1>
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
