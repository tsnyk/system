import { finishReading, nextWaiting } from '../db/slips'
import { logError } from '../errors'
import { fetchPreview } from './immich'
import { readPicture } from './files'
import { ReaderMissing, readSlip } from './read'

/** Server only. Reads the waiting slips one after the other, whether or not a page is open. */

const PAUSE_MS = 30_000

const store = globalThis as typeof globalThis & {
  __slipWorker?: { running: boolean; problem: string | null; pausedUntil: number }
}
const worker = (store.__slipWorker ??= { running: false, problem: null, pausedUntil: 0 })

export const slipProblem = () => worker.problem

/** Starts reading, unless it is running or has just failed. */
export function readWaitingSlips(): void {
  if (worker.running || Date.now() < worker.pausedUntil) return
  worker.running = true
  void run().finally(() => (worker.running = false))
}

async function run() {
  try {
    for (let slip = await nextWaiting(); slip; slip = await nextWaiting()) {
      let image: Uint8Array | 'gone' = slip.file ? await readPicture(slip.file) : 'gone'
      if (slip.assetId) {
        try {
          image = await fetchPreview(slip.assetId)
        } catch (error) {
          return pause('Immich does not answer. Its photos are read when it is back.', error)
        }
      }
      let data = null
      if (image !== 'gone') {
        try {
          data = await readSlip(image)
        } catch (error) {
          if (error instanceof ReaderMissing) {
            return pause('The program that reads text is not installed on the server.', error)
          }
          logError('slip_not_read', error) // only this picture; the user can fill it in
        }
      }
      await finishReading(slip.id, data)
      worker.problem = null
    }
  } catch (error) {
    pause('Reading has stopped. It goes on by itself in a moment.', error)
  }
}

function pause(problem: string, error: unknown) {
  worker.problem = problem
  worker.pausedUntil = Date.now() + PAUSE_MS
  logError('slips_paused', error)
}
