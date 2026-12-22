import type {
  Disks,
  Docker,
  Metrics,
  Services,
  TopicData,
  Topic,
} from '@/apps/infrastructure/types'

/**
 * What everyone may see of this machine on the public page (/). Each function builds its answer field by field,
 * so something the helper reports in the future stays private until it is added here.
 *
 * Left out, because it says nothing about how the machine is doing but helps someone attack it:
 * host name, kernel and software versions, image names, ports, container ids, serial numbers,
 * firmware, network names, and the paths and user names inside unit names.
 */

const UNAVAILABLE = 'Not available right now.'

/** "Debian GNU/Linux 13 (trixie)" → "Debian GNU/Linux" */
const withoutVersion = (os: string) => os.replace(/\s+v?\d.*$/, '')

const connection = (name: string) =>
  /^wl/.test(name) ? 'Wi-Fi' : /^(en|eth)/.test(name) ? 'Cable' : 'VPN'

/** Two connections of one kind become "VPN" and "VPN 2". */
function numbered(names: string[]): string[] {
  const seen = new Map<string, number>()
  return names.map((name) => {
    const count = (seen.get(name) ?? 0) + 1
    seen.set(name, count)
    return count === 1 ? name : `${name} ${count}`
  })
}

export function publicMetrics({ at, host, cpu, gpus, memory, ...rest }: Metrics): Metrics {
  const connections = numbered(rest.network.map(({ name }) => connection(name)))
  return {
    at,
    host: {
      name: '',
      os: withoutVersion(host.os),
      kernel: '',
      uptimeSeconds: host.uptimeSeconds,
    },
    cpu: {
      model: cpu.model,
      cores: cpu.cores,
      usage: cpu.usage,
      perCore: cpu.perCore,
      load: cpu.load,
      frequencies: cpu.frequencies,
    },
    gpus: gpus.map(({ name, usage, memoryUsed, memoryTotal, celsius, watts }) => ({
      name,
      usage,
      memoryUsed,
      memoryTotal,
      celsius,
      watts,
    })),
    memory: {
      total: memory.total,
      used: memory.used,
      available: memory.available,
      cached: memory.cached,
      swapTotal: memory.swapTotal,
      swapUsed: memory.swapUsed,
    },
    temperatures: rest.temperatures.map(({ sensor, label, celsius, critical }) => ({
      sensor,
      label,
      celsius,
      critical,
    })),
    fans: rest.fans.map(({ sensor, label, rpm }) => ({ sensor, label, rpm })),
    network: rest.network.map(({ receivedBytes, sentBytes, receiveRate, sendRate }, index) => ({
      name: connections[index],
      receivedBytes,
      sentBytes,
      receiveRate,
      sendRate,
    })),
    diskIo: rest.diskIo.map(({ name, readRate, writeRate, busy }) => ({
      name,
      readRate,
      writeRate,
      busy,
    })),
    history: rest.history.map(({ at, cpu, gpu, memory, celsius, receiveRate, sendRate }) => ({
      at,
      cpu,
      gpu,
      memory,
      celsius,
      receiveRate,
      sendRate,
    })),
  }
}

/** Only the system's own places are named; others could contain a user's or project's name. */
const place = (mount: string) =>
  /^\/(boot(\/efi)?|home|var|srv|opt|tmp)?$/.test(mount) ? mount : null

export function publicDisks({ at, filesystems, drives }: Disks): Disks {
  const places = numbered(filesystems.map(({ mount }) => place(mount) ?? 'Other storage'))
  return {
    at,
    filesystems: filesystems.map(({ type, total, used, available, usage }, index) => ({
      device: `Volume ${index + 1}`,
      mount: places[index],
      type,
      total,
      used,
      available,
      usage,
    })),
    drives: drives.map(({ device, model, kind, size, smart, smartError }) => ({
      device,
      model,
      serial: null,
      firmware: null,
      kind,
      size,
      smart: smart && {
        checkedAt: smart.checkedAt,
        passed: smart.passed,
        warnings: smart.warnings,
        celsius: smart.celsius,
        powerOnHours: smart.powerOnHours,
        powerCycles: smart.powerCycles,
        wearPercent: smart.wearPercent,
        attributes: smart.attributes.map(({ id, name, value, worst, threshold, raw, failing }) => ({
          id,
          name,
          value,
          worst,
          threshold,
          raw,
          failing,
        })),
      },
      smartError,
    })),
  }
}

export function publicDocker({ at, error, images, containers }: Docker): Docker {
  return {
    at,
    error: error && UNAVAILABLE,
    version: null,
    images: images && { count: images.count, size: images.size },
    containers: containers.map(
      ({ name, project, state, health, status, createdAt, cpu, memory, memoryLimit }) => ({
        id: name,
        name,
        image: '',
        project,
        state,
        health,
        status,
        createdAt,
        cpu,
        memory,
        memoryLimit,
        ports: [],
      }),
    ),
  }
}

/** "backup@home-anna.service" → "backup@.service": what follows the @ can be a path or a user. */
const withoutInstance = (name: string) => name.replace(/@.+(?=\.\w+$)/, '@')

export function publicServices({ at, error, systemState, units }: Services): Services {
  // Mounts, sockets and paths carry places on the disk in their names.
  const shown = units.filter(({ type }) => type === 'service' || type === 'timer')
  const names = numbered(shown.map(({ name }) => withoutInstance(name)))
  return {
    at,
    error: error && UNAVAILABLE,
    systemState,
    units: shown.map(
      ({ name, description, type, load, active, sub, memory, since, nextRun }, i) => ({
        name: names[i],
        description: name.includes('@') ? '' : description,
        type,
        load,
        active,
        sub,
        memory,
        since,
        nextRun,
      }),
    ),
  }
}

const REDACT: { [T in Topic]: (data: TopicData[T]) => TopicData[T] } = {
  metrics: publicMetrics,
  disks: publicDisks,
  docker: publicDocker,
  services: publicServices,
}

export const redact = <T extends Topic>(topic: T, data: TopicData[T]): TopicData[T] =>
  REDACT[topic](data)
