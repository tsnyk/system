/**
 * Keeps the answer of `load` for `ttl` ms, and shares one run between simultaneous callers. The
 * public page can have any number of visitors, but this machine is only asked once in a while.
 */
export function cached<T>(ttl: number, load: () => Promise<T>, now: () => number = Date.now) {
  let entry: { value: T; until: number } | null = null
  let running: Promise<T> | null = null
  return (): Promise<T> => {
    if (entry && now() < entry.until) return Promise.resolve(entry.value)
    running ??= load()
      .then((value) => {
        entry = { value, until: now() + ttl }
        return value
      })
      .finally(() => {
        running = null
      })
    return running
  }
}
