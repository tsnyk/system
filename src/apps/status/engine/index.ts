import { MonitorsRepo } from '../db/monitors'
import { getStatusPool } from '../db/pool'
import { runProbe } from '../probes'
import { createChecker } from './check'
import { createScheduler } from './scheduler'

export const monitorsRepo = new MonitorsRepo(getStatusPool)
export const check = createChecker({ repo: monitorsRepo, runProbe })
/** Started once, by src/instrumentation.ts. */
export const scheduler = createScheduler({ getPool: getStatusPool, repo: monitorsRepo, check })
