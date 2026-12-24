import { fetchTopic } from '@/apps/infrastructure/client'

import type { Probe } from '../types'

import { clean, down, text, up } from './shared'

/** A container of this machine, as infrastructure-helper sees it: the app never gets Docker itself. */
export const docker: Probe = async (config) => {
  const answer = await fetchTopic('docker')
  if (!answer.ok) return down(null, answer.error)
  if (answer.data.error) return down(null, answer.data.error)

  const name = text(config, 'container').replace(/^\//, '')
  const container = answer.data.containers.find((item) => item.name === name)
  if (!container) return down(null, 'There is no container with this name')

  const { state, health } = container
  const details = {
    containerState: state,
    ...(health && { containerHealth: health }),
    version: container.image,
  }
  const isUp = state === 'running' && health !== 'unhealthy'
  return (isUp ? up : down)(null, clean(container.status) || state, details)
}
