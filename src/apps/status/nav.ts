import {
  AlertTriangleIcon,
  CalendarClockIcon,
  PlusIcon,
  RadioTowerIcon,
} from '@/components/icons'
import type { AppNav } from '@/components/shell/nav'

export const STATUS_NAV: AppNav = {
  create: [{ title: 'Add monitor', href: '/-/status/new', icon: PlusIcon }],
  groups: [
    {
      label: 'Status',
      items: [
        { title: 'Monitors', href: '/-/status', icon: RadioTowerIcon, exact: true },
        { title: 'Incidents', href: '/-/status/incidents', icon: AlertTriangleIcon },
        { title: 'Maintenance', href: '/-/status/maintenance', icon: CalendarClockIcon },
      ],
    },
  ],
  itemLabel: 'Monitor',
}
