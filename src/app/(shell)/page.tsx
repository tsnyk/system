import Link from 'next/link'

import { APPS } from '@/apps/registry'
import { requireSession } from '@/auth/session'
import { PageContainer, PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'

export default async function DashboardPage() {
  await requireSession()

  return (
    <PageContainer>
      <PageHeader title="Apps" description="Everything you run, in one place." />
      <ul className="stagger grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {APPS.map((app) => (
          <li key={app.slug} className="animate-item">
            <Card className="relative h-full lift hover:bg-muted/40 hover:shadow-md">
              <CardHeader>
                <span className="mb-2 flex size-10 items-center justify-center rounded-lg border bg-background">
                  <app.icon className="size-5 transition-transform duration-200 group-hover/card:scale-115 group-hover/card:-rotate-6" />
                </span>
                <CardTitle>
                  {/* Stretched link: the whole card opens the app; the shortcuts sit above it. */}
                  <Link
                    href={`/${app.slug}`}
                    className="outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-3 focus-visible:after:ring-ring/50"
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
                    className="relative z-10"
                    nativeButton={false}
                    render={<Link href={link.href} />}
                  >
                    {link.title}
                  </Button>
                ))}
              </CardContent>
              {app.api && (
                <CardFooter className="font-mono text-xs text-muted-foreground">
                  {app.api}
                </CardFooter>
              )}
            </Card>
          </li>
        ))}
      </ul>
    </PageContainer>
  )
}
