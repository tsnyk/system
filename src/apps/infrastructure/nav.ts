import { ActivityIcon, CogIcon, ContainerIcon, HardDriveIcon } from '@/components/icons'
import type { AppNav } from '@/components/shell/nav'

export const INFRASTRUCTURE_NAV: AppNav = {
  groups: [
    {
      label: 'This machine',
      items: [
        { title: 'Overview', href: '/-/infrastructure', icon: ActivityIcon, exact: true },
        { title: 'Disks', href: '/-/infrastructure/disks', icon: HardDriveIcon },
        { title: 'Docker', href: '/-/infrastructure/docker', icon: ContainerIcon },
        { title: 'Services', href: '/-/infrastructure/services', icon: CogIcon },
      ],
    },
  ],
}
