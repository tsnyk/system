import type { ImportPreview, ImportTarget } from '../types'
import type { ImportDone } from './request'

/** One chosen file, from being read to being saved. */
export interface BatchFile {
  /** stable while the page is open */
  id: string
  name: string
  size: number
  state:
    | 'waiting' // for its turn to be read
    | 'reading'
    | 'locked' // needs a password, or the one given was wrong
    | 'ready' // can be saved
    | 'known' // nothing new in it: imported before, or every row is saved already
    | 'failed' // cannot be read, or could not be saved
    | 'saving'
    | 'saved'
  preview: ImportPreview | null
  /** where it goes; starts with the account it probably belongs to, or a new one */
  target: ImportTarget | null
  /** ticked files are saved; those with nothing new start unticked */
  selected: boolean
  /** set while `locked` after a wrong password, and when `failed` */
  problem: string | null
  result: ImportDone | null
}

export interface StatementBatch {
  files: BatchFile[]
  /** the tick "All files have the same password"; ticked to begin with */
  samePassword: boolean
  /** a file is being read or saved */
  busy: boolean
  /**
   * About the whole batch: files that were not added (chosen twice, too many, wrong type), or a
   * session that ended. `at` differs each time, so that the same message is announced again.
   */
  notice: { at: number; message: string } | null
  add: (files: Iterable<File>) => void
  remove: (id: string) => void
  setSamePassword: (same: boolean) => void
  /**
   * Opens a locked file. With `samePassword` the password is tried on every locked file and on those
   * that turn out to be locked later.
   */
  unlock: (id: string, password: string) => void
  setTarget: (id: string, target: ImportTarget) => void
  setSelected: (id: string, selected: boolean) => void
  /** Reads a failed file again. */
  retry: (id: string) => void
  /** Saves every ticked file that is ready, one after the other. One that fails does not stop the rest. */
  save: () => Promise<void>
  /** Puts everything away, passwords included. */
  reset: () => void
}
