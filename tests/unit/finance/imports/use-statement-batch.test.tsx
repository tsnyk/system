// @vitest-environment happy-dom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { StrictMode } from 'react'
import { afterEach, expect, it, vi } from 'vitest'

import { useStatementBatch } from '@/apps/finance/components/use-statement-batch'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('shows the state of the queue, and stops it when the page is left', async () => {
  let signal: AbortSignal | null | undefined
  vi.stubGlobal('fetch', (_url: string, init: RequestInit) => {
    signal = init.signal
    return new Promise((_resolve, reject) =>
      signal?.addEventListener('abort', () => reject(new Error('aborted'))),
    )
  })
  const { result, unmount } = renderHook(
    () => useStatementBatch({ accounts: [], onSaved: () => {} }),
    { wrapper: StrictMode },
  )
  expect(result.current).toMatchObject({ files: [], samePassword: true, busy: false })
  act(() => result.current.add([new File(['x'], 'a.pdf')]))
  await waitFor(() => expect(result.current.files[0]?.state).toBe('reading'))
  expect(result.current.busy).toBe(true)
  unmount()
  expect(signal?.aborted).toBe(true)
})
