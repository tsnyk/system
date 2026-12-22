import { FileIcon, ImagesIcon, LibraryIcon, NewspaperIcon, PackageIcon } from '@/components/icons'
import { Card, CardContent } from '@/components/ui/card'
import { publicCounts } from '@/public/data'
import { PublicInfrastructure } from '@/public/public-infrastructure'

export default async function PublicPage() {
  const { posts, books, items, photos, files } = await publicCounts()
  const counts = [
    { label: posts === 1 ? 'Post' : 'Posts', value: posts, icon: NewspaperIcon },
    { label: books === 1 ? 'Book' : 'Books', value: books, icon: LibraryIcon },
    { label: items === 1 ? 'Item' : 'Items', value: items, icon: PackageIcon },
    { label: photos === 1 ? 'Photo' : 'Photos', value: photos, icon: ImagesIcon },
    { label: files === 1 ? 'File stored' : 'Files stored', value: files, icon: FileIcon },
  ]
  return (
    <>
      <ul
        aria-label="In numbers"
        className="mx-auto grid w-full max-w-[1280px] grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 px-4 py-6 sm:gap-4 md:px-6"
      >
        {counts.map(({ label, value, icon: Icon }) => (
          <li key={label} className="animate-item">
            <Card className="h-full">
              <CardContent className="flex flex-wrap items-start justify-between gap-2 max-sm:px-3.5">
                <span className="min-w-0">
                  <span className="type-section block tabular-nums sm:type-title">
                    {value?.toLocaleString('en') ?? '–'}
                  </span>
                  <span className="text-sm text-muted-foreground">{label}</span>
                </span>
                <span className="flex size-10 items-center justify-center rounded-xl bg-brand-soft text-brand-soft-foreground max-sm:hidden">
                  <Icon className="size-5" />
                </span>
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>
      <PublicInfrastructure />
    </>
  )
}
