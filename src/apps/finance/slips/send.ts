/** Runs in the browser. Sends the chosen pictures, a few at a time. */

const AT_ONCE = 3

export interface SendState {
  total: number
  done: number
  /** given before */
  known: number
  /** names of what could not be sent, with the reason */
  failed: { name: string; error: string }[]
}

type Answer = { ok: true; known: boolean } | { ok: false; error: string }

export async function sendSlip(
  file: File,
  signal: AbortSignal,
): Promise<Answer & { stop?: boolean }> {
  try {
    const response = await fetch(`/-/finance/slips/upload?name=${encodeURIComponent(file.name)}`, {
      method: 'POST',
      body: file,
      headers: { 'Content-Type': file.type || 'application/octet-stream' },
      redirect: 'manual', // to the sign-in page, when the session has ended
      signal,
    })
    if (response.type === 'opaqueredirect') {
      return { ok: false, error: 'Your session has ended. Reload the page.', stop: true }
    }
    const answer = (await response.json()) as Answer
    // 401: signed out, 409: the queue is full. The other files would fail the same way.
    return { ...answer, stop: response.status === 401 || response.status === 409 }
  } catch {
    return { ok: false, error: 'Could not reach the server.' }
  }
}

export async function sendSlips(
  files: File[],
  onChange: (state: SendState) => void,
  signal: AbortSignal,
  send = sendSlip,
): Promise<SendState> {
  let state: SendState = { total: files.length, done: 0, known: 0, failed: [] }
  let next = 0
  let stopped = false
  const work = async () => {
    while (!stopped && !signal.aborted && next < files.length) {
      const file = files[next++]
      const answer = await send(file, signal)
      if (signal.aborted) return
      stopped ||= Boolean(answer.stop)
      state = {
        ...state,
        done: state.done + 1,
        known: state.known + (answer.ok && answer.known ? 1 : 0),
        failed: answer.ok
          ? state.failed
          : [...state.failed, { name: file.name, error: answer.error }],
      }
      onChange(state)
    }
  }
  await Promise.all(Array.from({ length: AT_ONCE }, work))
  return state
}
