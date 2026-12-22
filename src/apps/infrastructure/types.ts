/**
 * Contract between the infrastructure helper (helpers/infrastructure, runs on the host) and the
 * app. The helper answers GET /metrics, /disks, /docker and /services with these shapes.
 * Sizes are bytes, percentages 0–100, temperatures °C, times ISO 8601 (UTC). Anything the machine
 * does not report is null or an empty list, never a made-up 0.
 */

/** GET /metrics: cheap; asked every few seconds while the overview is open. */
export interface Metrics {
  at: string
  host: {
    name: string
    os: string
    kernel: string
    uptimeSeconds: number
  }
  cpu: {
    model: string
    cores: number
    /** null until two samples exist */
    usage: number | null
    perCore: number[]
    load: [number, number, number]
    /** MHz, per core */
    frequencies: number[]
  }
  gpus: Gpu[]
  memory: {
    total: number
    /** total − available */
    used: number
    available: number
    cached: number
    swapTotal: number
    swapUsed: number
  }
  temperatures: { sensor: string; label: string; celsius: number; critical: number | null }[]
  fans: { sensor: string; label: string; rpm: number }[]
  /** physical interfaces, Wi-Fi and VPN; no bridges or container interfaces */
  network: {
    name: string
    receivedBytes: number
    sentBytes: number
    /** bytes per second, null until two samples exist */
    receiveRate: number | null
    sendRate: number | null
  }[]
  diskIo: { name: string; readRate: number | null; writeRate: number | null; busy: number | null }[]
  /** one point every 10 s for the last hour, oldest first */
  history: HistoryPoint[]
}
export interface Gpu {
  name: string
  usage: number | null
  memoryUsed: number | null
  memoryTotal: number | null
  celsius: number | null
  watts: number | null
}
export interface HistoryPoint {
  at: string
  cpu: number | null
  gpu: number | null
  memory: number
  celsius: number | null
  receiveRate: number | null
  sendRate: number | null
}

/** GET /disks: file systems are read fresh, SMART data at most every 30 minutes. */
export interface Disks {
  at: string
  filesystems: {
    device: string
    mount: string
    type: string
    total: number
    used: number
    available: number
    usage: number
  }[]
  drives: Drive[]
}
export interface Drive {
  device: string
  model: string | null
  serial: string | null
  firmware: string | null
  kind: 'hdd' | 'ssd' | 'nvme' | 'unknown'
  size: number
  smart: {
    checkedAt: string
    /** null: the drive gives no verdict */
    passed: boolean | null
    /** short, human-readable problems such as "8 reallocated sectors"; empty when healthy */
    warnings: string[]
    celsius: number | null
    powerOnHours: number | null
    powerCycles: number | null
    /** SSD and NVMe: 0 = new, 100 = rated life used up */
    wearPercent: number | null
    attributes: {
      id: number | null
      name: string
      value: number | null
      worst: number | null
      threshold: number | null
      raw: string
      failing: boolean
    }[]
  } | null
  /** why `smart` is null, e.g. "asleep", "not supported" */
  smartError: string | null
}

/** GET /docker */
export interface Docker {
  at: string
  /** set when Docker cannot be reached; the rest is then empty */
  error: string | null
  version: string | null
  images: { count: number; size: number } | null
  containers: Container[]
}
export type ContainerState =
  'running' | 'exited' | 'paused' | 'restarting' | 'created' | 'removing' | 'dead'
export interface Container {
  id: string
  name: string
  image: string
  /** Compose project */
  project: string | null
  state: ContainerState
  health: 'healthy' | 'unhealthy' | 'starting' | null
  /** Docker's own words, e.g. "Up 12 hours (healthy)" */
  status: string
  createdAt: string
  /** of one core × cores of the machine: 100 = the whole machine; null when stopped */
  cpu: number | null
  memory: number | null
  memoryLimit: number | null
  ports: string[]
}

/** GET /services */
export interface Services {
  at: string
  error: string | null
  systemState: string | null
  /** services, timers, sockets and mounts, without device and scope noise */
  units: Unit[]
}
export interface Unit {
  name: string
  description: string
  type: 'service' | 'timer' | 'socket' | 'mount' | 'target' | 'path' | 'swap'
  load: string
  active: 'active' | 'reloading' | 'inactive' | 'failed' | 'activating' | 'deactivating'
  sub: string
  /** services only, when systemd accounts for it */
  memory: number | null
  /** when it entered its current state */
  since: string | null
  /** timers only */
  nextRun: string | null
}

export const TOPICS = ['metrics', 'disks', 'docker', 'services'] as const
export type Topic = (typeof TOPICS)[number]
export interface TopicData {
  metrics: Metrics
  disks: Disks
  docker: Docker
  services: Services
}
/** Answer of GET /-/infrastructure/live/<topic>, for the pages. */
export type LiveResult<T extends Topic> =
  { ok: true; data: TopicData[T] } | { ok: false; error: string }
