import type { Metadata } from 'next'

import { LibraryIcon, NewspaperIcon, PackageIcon } from '@/components/icons'
import { Card, CardContent } from '@/components/ui/card'
import { publicCounts } from '@/public/data'
import { PublicInfrastructure } from '@/public/public-infrastructure'

export const metadata: Metadata = { title: 'Public' }

export default async function PublicPage() {
  const { posts, books, items } = await publicCounts()
  const counts = [
    { label: posts === 1 ? 'Post' : 'Posts', value: posts, icon: NewspaperIcon },
    { label: books === 1 ? 'Book' : 'Books', value: books, icon: LibraryIcon },
    { label: items === 1 ? 'Item' : 'Items', value: items, icon: PackageIcon },
  ]
  return (
    <>
      <ul
        aria-label="In numbers"
        className="stagger mx-auto grid w-full max-w-7xl grid-cols-3 gap-3 p-4 md:gap-4 md:p-6"
      >
        {counts.map(({ label, value, icon: Icon }) => (
          <li key={label} className="animate-item">
            <Card className="h-full">
              <CardContent className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  <span className="block text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl">
                    {value?.toLocaleString('en') ?? '–'}
                  </span>
                  <span className="text-sm text-muted-foreground">{label}</span>
                </span>
                <Icon className="size-5 text-muted-foreground max-sm:hidden" />
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>
      <PublicInfrastructure />
    </>
  )
}
