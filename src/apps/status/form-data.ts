import { fetchTopic } from '@/apps/infrastructure/client'

import type { MonitorOption } from './components/monitor-picker'
import { listMonitors } from './service'

/** Server only. The monitors to choose from in a form. */
export async function monitorOptions(exceptId?: number): Promise<MonitorOption[]> {
  return (await listMonitors())
    .filter(({ id }) => id !== exceptId)
    .map(({ id, name, section }) => ({ id, name, section }))
}

const HELPER_WAIT_MS = 1500

/** Server only. What the form of a monitor suggests. Without the helper there are no containers. */
export async function editorData(exceptId?: number) {
  const [monitors, containers] = await Promise.all([
    monitorOptions(exceptId),
    Promise.race([
      fetchTopic('docker').then((docker) =>
        docker.ok ? docker.data.containers.map(({ name }) => name).sort() : [],
      ),
      new Promise<string[]>((resolve) => setTimeout(resolve, HELPER_WAIT_MS, [])),
    ]),
  ])
  const sections = [...new Set(monitors.flatMap(({ section }) => section ?? []))].sort()
  return { monitors, sections, suggestions: { container: containers } }
}
