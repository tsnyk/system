// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import {
  BACKGROUND_DEFAULTS,
  type SystemBackground,
  type SystemBackgrounds,
} from '@/system/background/settings'
import { BackgroundForm } from '@/system/components/background-form'
import { PickError, type PickedBackground } from '@/system/background/upload'

const mocks = vi.hoisted(() => ({
  save: vi.fn(async (_input: unknown): Promise<{ ok: boolean; error?: string }> => ({ ok: true })),
  remove: vi.fn(async (_image: string): Promise<{ ok: boolean; error?: string }> => ({ ok: true })),
  pick: vi.fn(),
  send: vi.fn(),
  refresh: vi.fn(),
}))
vi.mock('@/system/actions', () => ({
  saveBackgroundAction: mocks.save,
  deleteBackgroundAction: mocks.remove,
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mocks.refresh }) }))
vi.mock('@/system/background/upload', async (original) => ({
  ...(await original<typeof import('@/system/background/upload')>()),
  pickBackground: mocks.pick,
  sendBackground: mocks.send,
}))

vi.setConfig({ testTimeout: 60_000 })
beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
})
afterEach(cleanup)

const saved: SystemBackground = {
  ...BACKGROUND_DEFAULTS,
  image: 'a.webp',
  small: 'b.webp',
  video: null,
}
const other: SystemBackground = {
  ...BACKGROUND_DEFAULTS,
  image: 'c.webp',
  small: 'd.webp',
  video: 'e.mp4',
  dim: 60,
  x: 20,
}
const show = (
  computer: SystemBackground | null = null,
  problem: string | null = null,
  phone: SystemBackgrounds['phone'] = 'same',
) =>
  render(
    <BackgroundForm
      backgrounds={{ computer, phone }}
      library={computer ? [other, saved] : []}
      problem={problem}
    />,
  )
/** The other tab goes a moment later. */
const openPhone = async () => {
  fireEvent.click(screen.getByRole('tab', { name: 'Phone' }))
  await waitFor(() => expect(saveButton()).toBeTruthy())
}
const button = (name: RegExp) => screen.getByRole<HTMLButtonElement>('button', { name })
const saveButton = () => button(/Save background/)
const choose = (file: File) =>
  fireEvent.change(screen.getByLabelText('Background file'), { target: { files: [file] } })
const film = new File(['film'], 'film.mp4', { type: 'video/mp4' })
const picked: PickedBackground = {
  file: film,
  kind: 'video',
  url: 'blob:film',
  still: { blob: new Blob(['still']), url: 'blob:still' },
}

it('has nothing to save at first, and says who sees it', () => {
  show()
  expect(saveButton().disabled).toBe(true)
  expect(screen.queryByRole('slider')).toBeNull()
  expect(screen.queryByRole('button', { name: /Use default/ })).toBeNull()
  expect(screen.getByText(/Only seen when signed in/)).toBeTruthy()
})

it.each([
  ['the built-in background', null],
  ['another one', saved],
])('sends still picture and video, then saves both in place of %s', async (_name, before) => {
  mocks.pick.mockResolvedValue(picked)
  mocks.send.mockImplementation(async (kind: string, _body, onProgress: (part: number) => void) => {
    onProgress(1)
    return kind === 'image'
      ? { ok: true, files: { image: '1.webp', small: '2.webp' } }
      : { ok: true, files: { video: '3.mp4' } }
  })
  show(before)
  choose(film)
  await waitFor(() => expect(saveButton().disabled).toBe(false))
  fireEvent.change(await screen.findByRole('slider', { name: 'Dim' }), { target: { value: '40' } })
  expect(screen.getByText(/hard to read/)).toBeTruthy()
  fireEvent.click(saveButton())
  await waitFor(() => expect(mocks.refresh).toHaveBeenCalled())
  expect(mocks.send.mock.calls.map(([kind, body]) => [kind, body])).toEqual([
    ['image', picked.still!.blob],
    ['video', film],
  ])
  expect(mocks.save).toHaveBeenCalledWith({
    device: 'computer',
    background: {
      image: '1.webp',
      small: '2.webp',
      video: '3.mp4',
      dim: 40,
      blur: 0,
      x: 50,
      y: 50,
    },
  })
})

it('changes only the options without sending the files again, by slider or by a click', async () => {
  show(saved)
  const preview = screen.getByRole('group', { name: 'Background preview' })
  preview.getBoundingClientRect = () => ({ left: 10, top: 0, width: 200, height: 100 }) as DOMRect
  fireEvent.pointerDown(preview, { button: 0, clientX: 60, clientY: 90 })
  fireEvent.change(screen.getByRole('slider', { name: 'Blur' }), { target: { value: '12' } })
  fireEvent.click(saveButton())
  await waitFor(() => expect(mocks.save).toHaveBeenCalled())
  expect(mocks.send).not.toHaveBeenCalled()
  expect(mocks.save).toHaveBeenCalledWith({
    device: 'computer',
    background: { ...saved, blur: 12, x: 25, y: 90 },
  })
  // What was saved is what the next change is compared with.
  await waitFor(() => expect(saveButton().textContent).toBe(' Save background'))
  expect(saveButton().disabled).toBe(true)
})

it('goes back to the built-in background', async () => {
  show(saved)
  fireEvent.click(button(/Use default/))
  expect(screen.getByText('Built-in background')).toBeTruthy()
  fireEvent.click(saveButton())
  await waitFor(() =>
    expect(mocks.save).toHaveBeenCalledWith({ device: 'computer', background: null }),
  )
})

it('explains a refused file and a failed upload, and keeps the choice', async () => {
  mocks.pick.mockRejectedValueOnce(new PickError('This video is too large (120 MB).'))
  show()
  choose(film)
  expect((await screen.findByRole('alert')).textContent).toContain('too large')
  expect(saveButton().disabled).toBe(true)

  mocks.pick.mockResolvedValue(picked)
  mocks.send.mockResolvedValue({ ok: false, error: 'The disk of the server is full.' })
  choose(film)
  await screen.findByRole('slider', { name: 'Dim' })
  fireEvent.click(saveButton())
  expect((await screen.findByRole('alert')).textContent).toContain('disk')
  expect(mocks.save).not.toHaveBeenCalled()
  expect(saveButton().disabled).toBe(false)
})

it('says when the folder on the server is not usable', () => {
  show(null, 'The folder cannot be written to.')
  expect(screen.getByRole('alert').textContent).toContain('The folder cannot be written to.')
  expect(button(/Upload/).disabled).toBe(true)
})

it('uses an earlier background again, with the look it had', async () => {
  show(saved)
  expect(button(/Use image 2/).getAttribute('aria-pressed')).toBe('true')
  fireEvent.click(button(/Use video 1/))
  expect(button(/Use video 1/).getAttribute('aria-pressed')).toBe('true')
  expect(screen.getByRole<HTMLInputElement>('slider', { name: 'Dim' }).value).toBe('60')
  fireEvent.click(saveButton())
  await waitFor(() =>
    expect(mocks.save).toHaveBeenCalledWith({ device: 'computer', background: other }),
  )
  expect(mocks.send).not.toHaveBeenCalled()
})

it('deletes an earlier background after asking, but offers it only for unused ones', async () => {
  show(saved)
  expect(screen.queryByRole('button', { name: 'Delete image 2' })).toBeNull()
  fireEvent.click(button(/Use video 1/))
  fireEvent.click(button(/Delete video 1/))
  expect(mocks.remove).not.toHaveBeenCalled()
  fireEvent.click(await screen.findByRole('button', { name: 'Delete' }))
  await waitFor(() => expect(mocks.remove).toHaveBeenCalledWith('c.webp'))
  // The form had chosen it, and goes back to what is saved.
  await waitFor(() =>
    expect(
      screen
        .getByRole('button', { name: 'Use image 2', hidden: true })
        .getAttribute('aria-pressed'),
    ).toBe('true'),
  )
})

it('gives phones their own background, starting with the one of computers', async () => {
  show(saved)
  await openPhone()
  const same = screen.getByRole('switch', { name: 'Same as on computers' })
  expect(same.getAttribute('aria-checked')).toBe('true')
  expect(saveButton().disabled).toBe(true)
  expect(screen.queryByRole('slider')).toBeNull()

  fireEvent.click(same)
  fireEvent.click(button(/Use video 1/))
  fireEvent.click(saveButton())
  await waitFor(() =>
    expect(mocks.save).toHaveBeenCalledWith({ device: 'phone', background: other }),
  )
})

it('lets phones follow computers again', async () => {
  show(saved, null, other)
  // In use on phones, so it cannot be deleted from the other tab either.
  expect(screen.queryByRole('button', { name: /^Delete/ })).toBeNull()
  await openPhone()
  fireEvent.click(screen.getByRole('switch', { name: 'Same as on computers' }))
  fireEvent.click(saveButton())
  await waitFor(() =>
    expect(mocks.save).toHaveBeenCalledWith({ device: 'phone', background: 'same' }),
  )
})
