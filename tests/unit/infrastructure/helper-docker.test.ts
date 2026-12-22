import { describe, expect, it } from 'vitest'

import {
  dockerProblem,
  memoryInUse,
  toContainer,
} from '../../../helpers/infrastructure/lib/docker.mjs'
import { fixture } from './helper-fixtures'

const [running, stopped] = JSON.parse(fixture('docker-containers.json'))

describe('containers', () => {
  it('keeps the useful parts and nothing that can hold a secret', () => {
    const container = toContainer(running)
    expect(container).toEqual({
      id: '8ee067275df2',
      name: 'system-app-1',
      image: 'local/system:local',
      project: 'system',
      state: 'running',
      health: 'healthy',
      status: 'Up About an hour (healthy)',
      createdAt: '2026-12-22T03:12:03.000Z',
      cpu: null,
      memory: null,
      memoryLimit: null,
      ports: ['127.0.0.1:8080->80/tcp', '443/tcp', '9568->3000/tcp'],
    })
    expect(JSON.stringify(container)).not.toMatch(/not-for-anyone|private/)
  })

  it('reads the health from the status of older Docker versions', () => {
    const health = (Status: string) => toContainer({ ...running, Health: undefined, Status }).health
    expect(health('Up 5 seconds (health: starting)')).toBe('starting')
    expect(health('Up 2 hours (unhealthy)')).toBe('unhealthy')
    expect(health('Up 2 hours')).toBeNull()
  })

  it('has no health for stopped containers', () => {
    expect(toContainer(stopped)).toMatchObject({ state: 'exited', health: null, project: null })
  })

  it('does not count the file cache as memory in use', () => {
    expect(memoryInUse('1000', 'anon 500\ninactive_file 300\n')).toBe(700)
    expect(memoryInUse('100', 'inactive_file 300')).toBe(0)
  })

  it('explains why Docker is missing', () => {
    expect(dockerProblem({ code: 'ENOENT' })).toMatch(/not running/)
    expect(dockerProblem({ code: 'EACCES' })).toMatch(/may not/)
    expect(dockerProblem({ code: undefined })).toMatch(/did not answer/)
  })
})
