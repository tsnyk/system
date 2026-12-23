import { SignIn } from '@clerk/nextjs'
import type { Metadata } from 'next'

import { DASHBOARD_PATH } from '@/lib/paths'

export const metadata: Metadata = { title: 'Sign in' }

/**
 * Clerk's prebuilt sign-in. It lists every sign-in method enabled on the Clerk
 * instance (email, passkeys and any OAuth providers such as Google or GitHub),
 * so enabling a provider in the Clerk dashboard makes it appear here without
 * code changes. Sign-up is disabled: access is limited to CLERK_ALLOWED_USER_IDS.
 */
export default function SignInPage() {
  return (
    <SignIn
      routing="path"
      path="/sign-in"
      fallbackRedirectUrl={DASHBOARD_PATH}
      withSignUp={false}
      appearance={{
        elements: {
          // Important: Clerk's own widths win otherwise, and the card sticks out on phones.
          rootBox: 'w-full! max-w-sm!',
          cardBox: 'w-full! max-w-none! rounded-3xl! shadow-xl! ring-1 ring-foreground/8',
        },
      }}
    />
  )
}
