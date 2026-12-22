import type { Live } from '../use-live'
import type { Disks, Docker, Services } from '../types'

import { formatPercent, formatSize, fullness } from '../format'

export interface Problem {
  key: string
  tone: 'warning' | 'critical'
  title: string
  detail: string
  href: string
}

/** Read-only images are always 100% full; that is no problem. */
const ALWAYS_FULL = new Set(['squashfs', 'iso9660', 'erofs', 'udf', 'cramfs'])
export const canFillUp = (type: string) => !ALWAYS_FULL.has(type)

const DISKS = '/-/infrastructure/disks'
const DOCKER = '/-/infrastructure/docker'
const SERVICES = '/-/infrastructure/services'

function diskProblems({ drives, filesystems }: Disks): Problem[] {
  const found: Problem[] = []
  for (const { device, model, smart } of drives) {
    if (!smart || (smart.passed !== false && smart.warnings.length === 0)) continue
    const failing = smart.passed === false
    found.push({
      key: `drive:${device}`,
      tone: failing ? 'critical' : 'warning',
      title: `Drive ${device} ${failing ? 'is failing' : 'needs attention'}`,
      detail: [model, ...smart.warnings].filter(Boolean).join(' · '),
      href: DISKS,
    })
  }
  for (const { mount, usage, available, type } of filesystems) {
    const { tone } = fullness(usage)
    // "Filling up" is shown on the disks page; only nearly full disks are a problem here.
    if (tone !== 'critical' || !canFillUp(type)) continue
    found.push({
      key: `filesystem:${mount}`,
      tone,
      title: `${mount} is nearly full`,
      detail: `${formatPercent(usage)} used, ${formatSize(available)} free`,
      href: DISKS,
    })
  }
  return found
}

function dockerProblems({ error, containers }: Docker): Problem[] {
  if (error)
    return [
      {
        key: 'docker',
        tone: 'warning',
        title: 'Docker cannot be reached',
        detail: error,
        href: DOCKER,
      },
    ]
  return containers.flatMap(({ id, name, state, health, status }): Problem[] => {
    const word =
      state === 'dead'
        ? 'is dead'
        : state === 'restarting'
          ? 'keeps restarting'
          : state === 'running' && health === 'unhealthy'
            ? 'is unhealthy'
            : null
    if (!word) return []
    return [
      {
        key: `container:${id}`,
        tone: state === 'dead' ? 'critical' : 'warning',
        title: `Container ${name} ${word}`,
        detail: status,
        href: DOCKER,
      },
    ]
  })
}

function serviceProblems({ error, units }: Services): Problem[] {
  if (error)
    return [
      {
        key: 'services',
        tone: 'warning',
        title: 'The services cannot be read',
        detail: error,
        href: SERVICES,
      },
    ]
  return units
    .filter(({ active }) => active === 'failed')
    .map(({ name, description }) => ({
      key: `unit:${name}`,
      tone: 'critical' as const,
      title: `${name} failed`,
      detail: description,
      href: SERVICES,
    }))
}

/** Everything that needs attention, the most serious first. */
export function findProblems(topics: {
  disks: Disks | null
  docker: Docker | null
  services: Services | null
}): Problem[] {
  const all = [
    ...(topics.disks ? diskProblems(topics.disks) : []),
    ...(topics.services ? serviceProblems(topics.services) : []),
    ...(topics.docker ? dockerProblems(topics.docker) : []),
  ]
  return [
    ...all.filter(({ tone }) => tone === 'critical'),
    ...all.filter(({ tone }) => tone === 'warning'),
  ]
}

/** What could not be checked: "no problems" must not be claimed for it. */
export function uncheckedTopics(topics: Record<string, Live<unknown>>): string[] {
  return Object.entries(topics)
    .filter(([, live]) => live.error || live.ended)
    .map(([name]) => name)
}
