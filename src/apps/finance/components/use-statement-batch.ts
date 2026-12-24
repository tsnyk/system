'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'

import type { StatementBatch } from '../imports/batch'
import { StatementQueue, type BatchOptions } from '../imports/batch-queue'
import { importStatement, previewStatement } from '../imports/request'

const server = { preview: previewStatement, save: importStatement }

/** Several statements, read and saved one after the other. */
export function useStatementBatch({ accounts, onSaved }: BatchOptions): StatementBatch {
  const [queue] = useState(() => new StatementQueue(server, { accounts, onSaved }))
  useEffect(() => queue.configure({ accounts, onSaved }), [queue, accounts, onSaved])
  // Leaving the page stops the queue and forgets the passwords.
  useEffect(() => queue.reset, [queue])

  const state = useSyncExternalStore(queue.subscribe, queue.snapshot, queue.snapshot)
  const { add, remove, setSamePassword, unlock, setTarget, setSelected, retry, save, reset } = queue
  return {
    ...state,
    add,
    remove,
    setSamePassword,
    unlock,
    setTarget,
    setSelected,
    retry,
    save,
    reset,
  }
}
