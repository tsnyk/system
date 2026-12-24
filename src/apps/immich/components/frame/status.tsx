import { HardDriveIcon } from '@/components/icons'
import { Progress } from '@/components/ui/progress'
import { cn } from '@/lib/utils'

import { IMMICH_PATH } from '../../href'
import { getNotifications } from '../../server/library'
import { getStorage } from '../../server/service'
import Link from '../link'
import { HIDDEN_WHEN_SLIM } from './slim'

/** What the frame shows of Immich. Without an answer it leaves these out; the pages say why. */

export async function StorageUsed() {
  const storage = await getStorage()
  if (!storage.ok) return null
  const { diskUse, diskSize, diskUsagePercentage } = storage.data
  const text = `${diskUse} of ${diskSize}`
  return (
    <Link
      href={`${IMMICH_PATH}/server`}
      title={`Storage: ${text} used`}
      className="flex animate-page items-start gap-3 rounded-2xl px-3 py-2.5 outline-none hover:bg-foreground/6 focus-visible:ring-3 focus-visible:ring-ring"
    >
      <HardDriveIcon className="my-0.5 size-4 shrink-0" />
      <span className={cn('grid min-w-0 flex-1 gap-2', HIDDEN_WHEN_SLIM)}>
        <span className="text-sm leading-5">Storage</span>
        <Progress
          value={Math.round(diskUsagePercentage)}
          aria-label={`Disk ${Math.round(diskUsagePercentage)}% full`}
        />
        <span className="text-xs text-muted-foreground">{text}</span>
      </span>
    </Link>
  )
}

export async function UnreadMark() {
  const items = await getNotifications()
  const count = items.ok ? items.data.filter(({ readAt }) => !readAt).length : 0
  if (count === 0) return null
  return (
    <span className="absolute top-1.5 right-1.5 size-2.5 animate-pop rounded-full border-2 border-background bg-primary">
      <span className="sr-only">{count.toLocaleString('en')} new</span>
    </span>
  )
}
