import Link from 'next/link'
import { Suspense } from 'react'

import { listBookWishes } from '@/apps/books/wishlist'
import { listItemWishes } from '@/apps/items/wishlist'
import { APPS } from '@/apps/registry'
import { requireSession } from '@/auth/session'
import { HeartIcon } from '@/components/icons'
import { Badge } from '@/components/reui/badge'
import { accentScope, AppMark } from '@/components/shell/app-mark'
import { CardGrid, PageContainer, PageHeader } from '@/components/shell/page'
import { appPath } from '@/lib/paths'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { WISHLIST_PATH } from '@/wishlist/query'

/** How many wishes there are. Left out when a store cannot be read: half a count would be wrong. */
async function WishCount() {
  const count = await Promise.all([listBookWishes(), listItemWishes()]).then(
    ([books, items]) => books.length + items.length,
    () => 0,
  )
  return count > 0 ? <Badge size="sm">{count}</Badge> : null
}

export default async function DashboardPage() {
  await requireSession()

  return (
    <PageContainer>
      <PageHeader
        title="Apps"
        actions={
          <Button
            variant="outline"
            nativeButton={false}
            render={<Link href={WISHLIST_PATH} />}
          >
            <HeartIcon /> Wishlist
            <Suspense>
              <WishCount />
            </Suspense>
          </Button>
        }
      />
      <CardGrid list>
        {APPS.map((app) => (
          // Each card wears its own app's accent.
          <li key={app.slug} className="animate-item" {...accentScope(app.accentHue)}>
            <Card className="relative h-full hover:bg-[color-mix(in_oklch,var(--card),var(--primary)_4%)]">
              <CardHeader>
                <AppMark app={app} size="lg" className="mb-3" />
                <CardTitle>
                  {/* Stretched link: the whole card opens the app; the shortcuts sit above it. */}
                  <Link
                    href={appPath(app.slug)}
                    className="outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-3 focus-visible:after:ring-ring/60"
                  >
                    {app.name}
                  </Link>
                </CardTitle>
                <CardDescription>{app.description}</CardDescription>
              </CardHeader>
              <CardContent className="mt-auto flex flex-wrap gap-2">
                {app.links.map((link) => (
                  <Button
                    key={link.href}
                    variant="outline"
                    size="sm"
                    className="z-10"
                    nativeButton={false}
                    render={<Link href={link.href} />}
                  >
                    {link.title}
                  </Button>
                ))}
              </CardContent>
              {app.api && (
                <CardFooter className="font-mono text-xs text-muted-foreground">
                  <span className="truncate">{app.api}</span>
                </CardFooter>
              )}
            </Card>
          </li>
        ))}
      </CardGrid>
    </PageContainer>
  )
}
