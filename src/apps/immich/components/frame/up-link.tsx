'use client'

import { ArrowLeftIcon } from '@/components/icons'
import { isActive } from '@/components/shell/nav'
import { Button } from '@/components/ui/button'

import { IMMICH_NAV } from '../../nav'
import Link, { useImmichPathname } from '../link'

/** Administration has its tabs for this. */
const PARENTS = IMMICH_NAV.groups
  .flatMap((group) => group.items)
  .filter((item) => !item.exact && item.title !== 'Administration')

/** One step up from an album, a person and so on: the full page has no breadcrumbs. */
export function UpLink() {
  const pathname = useImmichPathname()
  const parent = PARENTS.find((item) => item.href !== pathname && isActive(pathname, item))
  if (!parent) return null
  return (
    <Button
      variant="ghost"
      className="mt-2 -mb-2 ml-1 self-start text-muted-foreground md:ml-2"
      nativeButton={false}
      render={<Link href={parent.href} />}
    >
      <ArrowLeftIcon /> {parent.title}
    </Button>
  )
}
