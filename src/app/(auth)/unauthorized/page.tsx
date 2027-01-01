import { SignOutButton } from '@clerk/nextjs'
import { auth } from '@clerk/nextjs/server'
import type { Metadata } from 'next'
import { redirect } from 'next/navigation'

import { isAllowedClerkUser } from '@/auth/allowlist'
import { SIGN_IN_PATH } from '@/auth/clerk'
import { CopyButton } from '@/components/copy-button'
import { ShieldAlertIcon } from '@/components/icons'
import { Button } from '@/components/ui/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import { DASHBOARD_PATH } from '@/lib/paths'

export const metadata: Metadata = { title: 'Access denied' }

/** Where a signed-in account that is not on the allowlist ends. It shows the ID the owner has to add. */
export default async function UnauthorizedPage() {
  const { userId } = await auth()
  if (!userId) redirect(SIGN_IN_PATH)
  if (isAllowedClerkUser(userId)) redirect(DASHBOARD_PATH)

  return (
    <Empty className="max-w-md rounded-3xl bg-card p-8 shadow-xl ring-1 ring-foreground/8 dark:ring-foreground/10">
      <EmptyHeader>
        <EmptyMedia variant="icon" className="animate-shake [animation-delay:250ms]">
          <ShieldAlertIcon />
        </EmptyMedia>
        <EmptyTitle>Access denied</EmptyTitle>
        <EmptyDescription>
          You are signed in, but this account is not allowed to use this system. To get access, send
          this user ID to the owner. If you are the owner, add it to{' '}
          <code className="font-mono text-foreground">CLERK_ALLOWED_USER_IDS</code>.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <div className="flex w-full items-center gap-2">
          <code className="min-w-0 flex-1 rounded-xl bg-muted px-3 py-2 text-left font-mono text-xs break-all">
            {userId}
          </code>
          <CopyButton value={userId} label="Copy user ID" />
        </div>
        <SignOutButton redirectUrl={SIGN_IN_PATH}>
          <Button className="w-full">Sign out and use another account</Button>
        </SignOutButton>
      </EmptyContent>
    </Empty>
  )
}
