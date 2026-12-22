import { describe, expect, it, vi } from 'vitest'

import { cached } from '../../../helpers/infrastructure/lib/cache.mjs'

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

describe('cached', () => {
  it('shares one run between callers', async () => {
    const load = vi.fn(async () => {
      await pause(20)
      return 'value'
    })
    const get = cached(load, { ttl: 1000 })
    expect(await Promise.all([get(), get()])).toEqual(['value', 'value'])
    expect(await get()).toBe('value')
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('answers with the outdated value while it loads the next one', async () => {
    let count = 0
    const get = cached(async () => ++count, { ttl: 0 })
    expect(await get()).toBe(1)
    await pause(5)
    expect(await get()).toBe(1)
    await pause(5)
    expect(await get()).toBe(2)
  })

  it('stops waiting when it takes too long, and tries again after an error', async () => {
    const slow = cached(() => pause(200).then(() => 'late'), { ttl: 1000, patience: 10 })
    expect(await slow()).toBeUndefined()

    const load = vi.fn().mockRejectedValueOnce(new Error('no')).mockResolvedValue('yes')
    const get = cached(load, { ttl: 1000 })
    await expect(get()).rejects.toThrow('no')
    expect(await get()).toBe('yes')
  })
})
