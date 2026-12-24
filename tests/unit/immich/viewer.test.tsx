// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { Viewer } from '@/apps/immich/components/viewer/viewer'

vi.mock('next/navigation', () => ({
  usePathname: () => '/-/immich',
  useRouter: () => ({ refresh: vi.fn() }),
}))
vi.setConfig({ testTimeout: 30_000 })
// The details never arrive; the photos do not need them.
beforeEach(() =>
  vi.stubGlobal(
    'fetch',
    vi.fn(() => new Promise(() => undefined)),
  ),
)
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const items = ['a', 'b', 'c'].map((id) => ({
  id,
  ratio: 1,
  isFavorite: false,
  isImage: true,
  duration: null,
}))

function Page({ mode = 'timeline' }: { mode?: 'timeline' | 'trash' }) {
  const [open, setOpen] = useState<string | null>('a')
  return <Viewer mode={mode} items={items} openId={open} onOpen={setOpen} onDone={vi.fn()} />
}

/** Presses a key where the focus is, inside the dialog, as a person does. */
const press = (key: string, target: Element = screen.getByRole('button', { name: 'Close' })) =>
  fireEvent.keyDown(target, { key })

it('goes through the photos with the arrow keys', async () => {
  render(<Page />)
  await screen.findByText('1 of 3')
  press('ArrowRight')
  await screen.findByText('2 of 3')
  press('ArrowRight')
  await screen.findByText('3 of 3')
  press('ArrowRight')
  await screen.findByText('3 of 3')
  press('ArrowLeft')
  await screen.findByText('2 of 3')
})

it('stays on the photo while asking whether to delete it', async () => {
  render(<Page mode="trash" />)
  await screen.findByText('1 of 3')
  fireEvent.click(screen.getByRole('button', { name: 'Delete forever' }))
  press('ArrowRight', await screen.findByRole('button', { name: 'Cancel' }))
  expect(screen.getByText('1 of 3')).toBeTruthy()
})
