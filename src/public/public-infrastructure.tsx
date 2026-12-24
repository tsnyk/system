'use client'

import { DisksView } from '@/apps/infrastructure/components/disks-view'
import { DockerView } from '@/apps/infrastructure/components/docker-view'
import { OverviewView } from '@/apps/infrastructure/components/overview-view'
import { ServicesView } from '@/apps/infrastructure/components/services-view'
import { LiveSourceContext } from '@/apps/infrastructure/components/use-live'
import { ActivityIcon, CogIcon, ContainerIcon, HardDriveIcon } from '@/components/icons'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'

const VIEWS = [
  { value: 'overview', label: 'Overview', icon: ActivityIcon, View: OverviewView },
  { value: 'disks', label: 'Disks', icon: HardDriveIcon, View: DisksView },
  { value: 'docker', label: 'Docker', icon: ContainerIcon, View: DockerView },
  { value: 'services', label: 'Services', icon: CogIcon, View: ServicesView },
]

const SOURCE = { base: '/live', isPublic: true, minInterval: 5_000 }

/** The pages of the Infrastructure app as tabs. Only the open tab asks for data. */
export function PublicInfrastructure() {
  return (
    <LiveSourceContext value={SOURCE}>
      <Tabs defaultValue="overview" className="gap-0">
        <div className="mx-auto w-full max-w-7xl px-4 md:px-6">
          <TabsList className="max-sm:w-full" aria-label="About this machine">
            {VIEWS.map(({ value, label, icon: Icon }) => (
              <TabsTrigger key={value} value={value} className="sm:px-3">
                <Icon className="max-sm:hidden" /> {label}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        {VIEWS.map(({ value, View }) => (
          <TabsContent key={value} value={value}>
            <View />
          </TabsContent>
        ))}
      </Tabs>
    </LiveSourceContext>
  )
}
