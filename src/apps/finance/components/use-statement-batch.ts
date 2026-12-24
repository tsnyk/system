'use client'

import type { StatementBatch } from '../imports/batch'
import type { Account } from '../types'

const nothing = () => {}

/** The queue behind the import of several statements. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- the queue follows
export function useStatementBatch(options: {
  accounts: Account[]
  /** called once after `save`, if anything was saved */
  onSaved: () => void
}): StatementBatch {
  return {
    files: [],
    samePassword: true,
    busy: false,
    notice: null,
    add: nothing,
    remove: nothing,
    setSamePassword: nothing,
    unlock: nothing,
    setTarget: nothing,
    setSelected: nothing,
    retry: nothing,
    save: async () => {},
    reset: nothing,
  }
}
