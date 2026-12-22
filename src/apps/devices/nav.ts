import { DevicesIcon, PlusIcon } from '@/components/icons'
import type { AppNav } from '@/components/shell/nav'

export const DEVICES_NAV: AppNav = {
  create: [{ title: 'Add device', href: '/-/devices/new', icon: PlusIcon }],
  groups: [
    {
      label: 'Devices',
      items: [{ title: 'All devices', href: '/-/devices', icon: DevicesIcon, exact: true }],
    },
  ],
  itemLabel: 'Device',
}
