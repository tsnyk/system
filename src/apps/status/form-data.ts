import { fetchTopic } from '@/apps/infrastructure/client'

import type { MonitorOption } from './components/monitor-picker'
import { listMonitors, listSections } from './service'

/** Server only. The monitors to choose from in a form. */
export async function monitorOptions(exceptId?: number): Promise<MonitorOption[]> {
  return (await listMonitors())
    .filter(({ id }) => id !== exceptId)
    .map(({ id, name, section }) => ({ id, name, section }))
}

const HELPER_WAIT_MS = 1500

/** Server only. What the form of a monitor suggests. Without the helper there are no containers. */
export async function editorData(exceptId?: number) {
  const [monitors, sections, containers] = await Promise.all([
    monitorOptions(exceptId),
    listSections(),
    Promise.race([
      fetchTopic('docker').then((docker) =>
        docker.ok ? docker.data.containers.map(({ name }) => name).sort() : [],
      ),
      new Promise<string[]>((resolve) => setTimeout(resolve, HELPER_WAIT_MS, [])),
    ]),
  ])
  return {
    monitors,
    sections: sections.map(({ name }) => name),
    suggestions: { container: containers },
  }
}
