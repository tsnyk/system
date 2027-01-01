import { SignIn } from '@clerk/nextjs'
import type { Metadata } from 'next'

import { authCardAppearance, SIGN_IN_PATH, SIGN_UP_PATH } from '@/auth/clerk'
import { DASHBOARD_PATH } from '@/lib/paths'

export const metadata: Metadata = { title: 'Sign in' }

/**
 * Clerk's prebuilt sign-in. It lists every sign-in method enabled on the Clerk
 * instance (email, passkeys and any OAuth providers such as Google or GitHub),
 * so enabling a provider in the Clerk dashboard makes it appear here without
 * code changes. New accounts are made on /sign-up; Clerk links to it only while sign-up is open
 * in its dashboard.
 */
export default function SignInPage() {
  return (
    <SignIn
      routing="path"
      path={SIGN_IN_PATH}
      signUpUrl={SIGN_UP_PATH}
      fallbackRedirectUrl={DASHBOARD_PATH}
      withSignUp={false}
      appearance={authCardAppearance}
    />
  )
}
