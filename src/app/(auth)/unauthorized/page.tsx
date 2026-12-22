import { SignOutButton } from '@clerk/nextjs'
import { ShieldAlertIcon } from '@/components/icons'
import type { Metadata } from 'next'

import { Button } from '@/components/ui/button'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'

export const metadata: Metadata = { title: 'Access denied' }

export default function UnauthorizedPage() {
  return (
    <Empty className="max-w-md rounded-3xl bg-card p-8 shadow-xl ring-1 ring-foreground/8 dark:ring-foreground/10">
      <EmptyHeader>
        <EmptyMedia variant="icon" className="animate-shake [animation-delay:250ms]">
          <ShieldAlertIcon />
        </EmptyMedia>
        <EmptyTitle>Access denied</EmptyTitle>
        <EmptyDescription>
          You are signed in, but this account is not allowed to use this system. If it is yours, add the
          account&apos;s Clerk user ID to <code className="font-mono text-foreground">CLERK_ALLOWED_USER_IDS</code>.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <SignOutButton redirectUrl="/sign-in">
          <Button className="w-full">Sign out and use another account</Button>
        </SignOutButton>
      </EmptyContent>
    </Empty>
  )
}
