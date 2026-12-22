/**
 * Keeps the last result of `load` for `ttl` ms (or what `ttl(value)` says). Callers share one run.
 * An outdated value is returned at once while the next one loads, unless it is older than
 * `maxStale`. With nothing to return, callers wait `patience` ms at most and then get undefined.
 * `load` must not throw for expected problems.
 */
export function cached(load, { ttl, maxStale = Infinity, patience = 8000 }) {
  let entry = null
  let running = null

  function start() {
    running ??= Promise.resolve()
      .then(load)
      .then((value) => {
        entry = { value, at: performance.now() }
        return value
      })
      .finally(() => {
        running = null
      })
    return running
  }

  return async function get() {
    const age = entry ? performance.now() - entry.at : Infinity
    if (entry && age < (typeof ttl === 'function' ? ttl(entry.value) : ttl)) return entry.value
    const next = start()
    if (entry && age < maxStale) {
      next.catch((error) => console.error('Refresh failed:', error))
      return entry.value
    }
    return withPatience(next, patience)
  }
}

/** The result of `promise`, or undefined after `ms`; the work goes on in the background. */
export function withPatience(promise, ms) {
  let timer
  const timeout = new Promise((resolve) => {
    timer = setTimeout(resolve, ms)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}
