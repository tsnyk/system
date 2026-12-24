import type { Metadata } from 'next'

import Link from '@/apps/immich/components/link'
import { ImmichPage } from '@/apps/immich/components/page'
import { Rows } from '@/apps/immich/components/panel'
import { IMMICH_PATH } from '@/apps/immich/href'
import { requireSession } from '@/auth/session'
import {
  ChevronRightIcon,
  HardDriveIcon,
  ImagesIcon,
  MapPinIcon,
  WrenchIcon,
} from '@/components/icons'

export const metadata: Metadata = { title: 'Utilities' }

const TOOLS = [
  {
    href: 'duplicates',
    icon: ImagesIcon,
    title: 'Duplicates',
    text: 'Photos that look the same. Keep the best one.',
  },
  {
    href: 'large',
    icon: HardDriveIcon,
    title: 'Large files',
    text: 'What takes the most room.',
  },
  {
    href: 'places',
    icon: MapPinIcon,
    title: 'Photos without a place',
    text: 'Choose them and say where they were taken.',
  },
  {
    href: 'workflows',
    icon: WrenchIcon,
    title: 'Rules',
    text: 'Sort new photos into albums by themselves.',
  },
]

export default async function ImmichUtilitiesPage() {
  await requireSession()
  return (
    <ImmichPage title="Utilities" description="Tidy up your library.">
      <Rows>
        {TOOLS.map(({ href, icon: Icon, title, text }) => (
          <li key={href}>
            <Link
              href={`${IMMICH_PATH}/utilities/${href}`}
              className="flex items-center gap-4 p-4 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-inset sm:px-5"
            >
              <Icon className="size-5 shrink-0 text-primary" />
              <span className="grid min-w-0 flex-1">
                <span className="font-medium">{title}</span>
                <span className="text-sm text-muted-foreground">{text}</span>
              </span>
              <ChevronRightIcon className="size-5 shrink-0 text-muted-foreground" />
            </Link>
          </li>
        ))}
      </Rows>
    </ImmichPage>
  )
}
