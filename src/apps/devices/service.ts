import { DevicesRepo } from './db/devices'
import { getDevicesPool } from './db/pool'

export type { DevicesRepo }

export const devicesRepo = new DevicesRepo(getDevicesPool)
