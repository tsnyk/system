import { getEnv } from '../lib/env'
import { DASHBOARD_PATH } from '../lib/paths'

export const SIGN_IN_PATH = '/sign-in'
export const SIGN_UP_PATH = '/sign-up'
export const UNAUTHORIZED_PATH = '/unauthorized'

/**
 * Clerk keys are injected at runtime (not baked into the image at build time),
 * so the same GHCR image works with any Clerk instance.
 */
export function getClerkProviderProps() {
  const env = getEnv()
  return {
    publishableKey: env.CLERK_PUBLISHABLE_KEY,
    signInUrl: SIGN_IN_PATH,
    signUpUrl: SIGN_UP_PATH,
    signInFallbackRedirectUrl: DASHBOARD_PATH,
    signUpFallbackRedirectUrl: DASHBOARD_PATH,
    afterSignOutUrl: SIGN_IN_PATH,
  }
}

/** Look of Clerk's sign-in and sign-up cards. Its other colours come from the shadcn theme. */
export const authCardAppearance = {
  elements: {
    // Important: Clerk's own widths win otherwise, and the card sticks out on phones.
    rootBox: 'w-full! max-w-sm!',
    cardBox: 'w-full! max-w-none! rounded-3xl! shadow-xl! ring-1 ring-foreground/8',
  },
}
