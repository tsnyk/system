import { createHash, randomBytes } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { PARTS_FROM_BYTES, UPLOAD_PART_BYTES } from '@/apps/immich/href'
import { headerText } from '@/apps/immich/server/transfers'
import { isMedia } from '@/apps/immich/upload/files'
import { UploadQueue, type Counts } from '@/apps/immich/upload/queue'
import { sendFile } from '@/apps/immich/upload/send'
import { fileSha1, Sha1 } from '@/apps/immich/upload/sha1'

vi.mock('@/lib/env', () => ({ getEnv: () => ({}) }))

const ID = '0b5c1f6e-8a3d-4c2b-9e7f-1a2b3c4d5e6f'

describe('SHA-1', () => {
  it('gives the same as Node, however the pieces fall', async () => {
    for (const size of [0, 1, 55, 56, 63, 64, 65, 119, 120, 1000, 70_001]) {
      const data = new Uint8Array(randomBytes(size))
      const cut = Math.floor(size / 3)
      const hash = new Sha1().update(data.subarray(0, cut)).update(data.subarray(cut)).digest()
      const right = createHash('sha1').update(data).digest()
      expect(Buffer.from(hash).equals(right)).toBe(true)
      expect(await fileSha1(new Blob([data]))).toBe(right.toString('base64'))
    }
  })
})

it('writes file names for a header', () => {
  expect(headerText('IMG "1".jpg')).toBe('"IMG \\"1\\".jpg"')
  expect(headerText('ก"%.jpg')).toBe('%"%e0%b8%81%22%25.jpg"')
})

it('knows photos and videos, also without a type', () => {
  expect(isMedia({ name: 'a.CR3', type: '' })).toBe(true)
  expect(isMedia({ name: 'clip', type: 'video/mp4' })).toBe(true)
  expect(isMedia({ name: 'notes.txt', type: 'text/plain' })).toBe(false)
  expect(isMedia({ name: '._IMG.jpg', type: 'image/jpeg' })).toBe(false)
})

/** Answers like our own addresses; `null` breaks the connection. */
type Answer = { status?: number; body: unknown } | null
let calls: string[] = []
let answer: (path: string) => Answer = () => null
class FakeRequest {
  upload = {}
  status = 0
  response: unknown = null
  onload = () => undefined
  onerror = () => undefined
  onloadend = () => undefined
  private url = ''
  open(_: string, url: string) {
    this.url = url.replace('/-/immich/data/', '')
  }
  setRequestHeader() {}
  abort() {}
  send() {
    calls.push(this.url)
    const given = answer(this.url)
    queueMicrotask(() => {
      if (given) {
        this.status = given.status ?? 200
        this.response = given.body
        this.onload()
      } else this.onerror()
      this.onloadend()
    })
  }
}
const accept = { body: { results: [{ id: 'file', action: 'accept' }] } }
const options = {
  signal: new AbortController().signal,
  onProgress: () => undefined,
  wait: () => 0,
}

describe('sendFile', () => {
  beforeEach(() => {
    calls = []
    vi.stubGlobal('XMLHttpRequest', FakeRequest)
  })
  afterEach(() => vi.unstubAllGlobals())

  it('does not send what Immich has', async () => {
    answer = () => ({
      body: { results: [{ action: 'reject', reason: 'duplicate', assetId: ID, isTrashed: true }] },
    })
    expect(await sendFile(new File(['x'], 'a.jpg'), options)).toEqual({
      id: ID,
      status: 'duplicate',
      isTrashed: true,
    })
    expect(calls).toEqual(['upload-check'])
  })

  it('tries again when the connection breaks, but not when Immich says no', async () => {
    let tries = 0
    answer = (path) =>
      path === 'upload-check'
        ? accept
        : ++tries < 3
          ? null
          : { status: 201, body: { id: ID, status: 'created' } }
    expect((await sendFile(new File(['x'], 'a.jpg'), options)).status).toBe('created')
    expect(tries).toBe(3)

    answer = (path) =>
      path === 'upload-check' ? accept : { status: 400, body: { error: { message: 'No.' } } }
    await expect(sendFile(new File(['x'], 'a.jpg'), options)).rejects.toThrow('No.')
  })

  it('goes on in the middle of a large file', async () => {
    const file = new File([new Uint8Array(PARTS_FROM_BYTES + 5)], 'a.mp4')
    let broken = false
    answer = (path) => {
      if (path === 'upload-check') return accept
      if (path === 'upload-start') return { body: { id: ID, offset: 0 } }
      if (path === `upload-state/${ID}`) return { body: { offset: UPLOAD_PART_BYTES + 7 } }
      if (path.includes('last=1')) return { body: { id: ID, status: 'created' } }
      if (path.includes(`offset=${UPLOAD_PART_BYTES}`) && !broken) {
        broken = true
        return null
      }
      return { body: { offset: 0 } }
    }
    expect((await sendFile(file, options)).status).toBe('created')
    expect(calls.slice(2)).toEqual([
      `upload-part/${ID}?offset=0`,
      `upload-part/${ID}?offset=${UPLOAD_PART_BYTES}`,
      `upload-state/${ID}`,
      `upload-part/${ID}?offset=${UPLOAD_PART_BYTES + 7}&last=1`,
    ])
  })
})

describe('UploadQueue', () => {
  const file = (name: string) => new File([name], name)
  const finished = (queue: UploadQueue) =>
    new Promise<Counts>((resolve) => (queue.onFinished = resolve))

  it('fills the album, keeps failures and sends them again', async () => {
    const toAlbum = vi.fn(async () => ({ ok: true as const }))
    let fail = true
    const queue = new UploadQueue(async ({ name }) => {
      if (name === 'bad' && fail) throw new Error('No.')
      return { id: name, status: 'created' }
    }, toAlbum)
    let done = finished(queue)
    queue.add(['a', 'bad', 'b', 'c'].map(file), { id: ID, name: 'Trip' })
    expect(await done).toMatchObject({ created: 3, failed: 1 })
    expect(toAlbum).toHaveBeenCalledWith(ID, ['a', 'b', 'c'])

    fail = false
    done = finished(queue)
    queue.retry(queue.snapshot().flatMap(({ key, status }) => (status === 'failed' ? [key] : [])))
    expect(await done).toMatchObject({ created: 4, failed: 0 })
    expect(toAlbum).toHaveBeenLastCalledWith(ID, ['bad'])
  })

  it('stops', async () => {
    const queue = new UploadQueue(
      (_, { signal }) =>
        new Promise((_resolve, reject) =>
          signal.addEventListener('abort', () => reject(signal.reason)),
        ),
      async () => ({ ok: true }),
    )
    const done = finished(queue)
    queue.add(['a', 'b', 'c', 'd', 'e'].map(file))
    queue.stop()
    expect(await done).toMatchObject({ stopped: 5 })
    expect(queue.busy()).toBe(false)
  })
})
