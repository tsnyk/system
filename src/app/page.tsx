import { UserButton } from '@clerk/nextjs'
import Link from 'next/link'

import { APPS } from '@/apps/registry'
import { requireSession } from '@/auth/session'
import { PageContainer, PageHeader } from '@/components/page-header'
import { SystemBrand } from '@/components/system-brand'
import { ThemeToggle } from '@/components/theme-toggle'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'

export default async function DashboardPage() {
  await requireSession()

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex h-14 items-center justify-between border-b px-4 md:px-6">
        <SystemBrand />
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <UserButton />
        </div>
      </header>
      <main className="flex flex-1 flex-col">
        <PageContainer>
          <PageHeader title="Apps" description="Everything you run, in one place." />
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {APPS.map((app) => (
              <li key={app.slug}>
                <Card className="relative h-full transition-colors hover:bg-muted/40">
                  <CardHeader>
                    <span className="mb-2 flex size-10 items-center justify-center rounded-lg border bg-background">
                      <app.icon className="size-5" />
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
                    <CardFooter className="font-mono text-xs text-muted-foreground">{app.api}</CardFooter>
                  )}
                </Card>
              </li>
            ))}
          </ul>
        </PageContainer>
      </main>
    </div>
  )
}
