import {
  CircleAlertIcon,
  CircleCheckIcon,
  ClockIcon,
  PauseIcon,
  WrenchIcon,
} from '@/components/icons'
import { Badge } from '@/components/reui/badge'

import { STATUS } from '../labels'
import type { MonitorStatus } from '../types'

export const STATUS_ICON = {
  up: CircleCheckIcon,
  down: CircleAlertIcon,
  pending: ClockIcon,
  maintenance: WrenchIcon,
  paused: PauseIcon,
}

export function StatusBadge({ status, className }: { status: MonitorStatus; className?: string }) {
  const Icon = STATUS_ICON[status]
  return (
    <Badge variant={STATUS[status].tone} className={className}>
      <Icon /> {STATUS[status].label}
    </Badge>
  )
}
