import { SignUp } from '@clerk/nextjs'
import type { Metadata } from 'next'

import { authCardAppearance, SIGN_IN_PATH, SIGN_UP_PATH } from '@/auth/clerk'
import { DASHBOARD_PATH } from '@/lib/paths'

export const metadata: Metadata = { title: 'Sign up' }

/**
 * Clerk's prebuilt sign-up, with the same methods as the sign-in. Who may create an account is set
 * in the Clerk dashboard (docs/clerk.md); in restricted mode Clerk shows a notice instead of the form.
 * An account alone opens nothing: until its ID is in CLERK_ALLOWED_USER_IDS, it ends on /unauthorized.
 */
export default function SignUpPage() {
  return (
    <SignUp
      routing="path"
      path={SIGN_UP_PATH}
      signInUrl={SIGN_IN_PATH}
      fallbackRedirectUrl={DASHBOARD_PATH}
      appearance={authCardAppearance}
    />
  )
}
