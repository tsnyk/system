'use client'

import { useRouter } from 'next/navigation'

import { ChevronsUpDownIcon, CheckIcon, HardDriveIcon, MonitorIcon } from '@/components/icons'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

import { DISK_PATH } from '../paths'

/**
 * Explorer shows one of two places: the files stored in this system, or a folder of this machine
 * (read only). This dropdown switches between them. `disk` is null when browsing the machine is off.
 */
export function SourceSwitch({
  current,
  disk,
}: {
  current: 'stored' | 'disk'
  disk: { label: string } | null
}) {
  const router = useRouter()
  const sources = [
    { key: 'stored', label: 'Stored files', href: '/-/files', icon: HardDriveIcon },
    ...(disk ? [{ key: 'disk', label: disk.label, href: DISK_PATH, icon: MonitorIcon }] : []),
  ] as const
  const active = sources.find((source) => source.key === current) ?? sources[0]
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="outline"
            className="w-fit max-w-full gap-2 pr-3"
            aria-label="Choose what to browse"
          />
        }
      >
        <active.icon className="text-primary" />
        <span className="truncate">{active.label}</span>
        <ChevronsUpDownIcon className="text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-56">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Browse</DropdownMenuLabel>
          {sources.map((source) => (
            <DropdownMenuItem key={source.key} onClick={() => router.push(source.href)}>
              <source.icon />
              <span className="flex-1">{source.label}</span>
              {source.key === current && <CheckIcon />}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
