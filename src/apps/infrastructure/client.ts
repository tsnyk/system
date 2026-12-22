import { getEnv } from '@/lib/env'

import { TOPICS, type LiveResult, type Topic } from './types'

/** Server only. Asks the infrastructure helper, the one container that may look at the machine. */

// The first SMART check of all disks is slow; the helper then remembers it.
const TIMEOUT_MS: Record<Topic, number> = {
  metrics: 5_000,
  disks: 60_000,
  docker: 12_000,
  services: 12_000,
}
const MAX_BYTES = 2 * 1024 * 1024

const NOT_RUNNING =
  'The infrastructure helper is not running. Start it with: docker compose up -d infrastructure-helper'
const TOO_SLOW = 'The infrastructure helper took too long to answer. It will be asked again.'
const BAD_ANSWER = 'The infrastructure helper gave an answer that could not be read.'

const pending = new Map<Topic, Promise<LiveResult<Topic>>>()

export function isTopic(value: unknown): value is Topic {
  return TOPICS.includes(value as Topic)
}

/** Never throws. Callers that ask for the same topic at the same time share one request. */
export function fetchTopic<T extends Topic>(topic: T): Promise<LiveResult<T>> {
  let request = pending.get(topic)
  if (!request) {
    request = ask(topic).finally(() => pending.delete(topic))
    pending.set(topic, request)
  }
  return request as Promise<LiveResult<T>>
}

async function ask(topic: Topic): Promise<LiveResult<Topic>> {
  let connected = false
  try {
    if (!isTopic(topic)) return { ok: false, error: BAD_ANSWER }
    const response = await fetch(`${getEnv().INFRASTRUCTURE_HELPER_URL}/${topic}`, {
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS[topic]),
    })
    connected = true
    if (!response.ok) {
      await response.body?.cancel()
      return {
        ok: false,
        error: `The infrastructure helper reported a problem (${response.status}).`,
      }
    }
    const data = JSON.parse(await readText(response))
    if (typeof data?.at !== 'string') return { ok: false, error: BAD_ANSWER }
    return { ok: true, data }
  } catch (error) {
    if (error instanceof Error && error.name === 'TimeoutError') {
      return { ok: false, error: TOO_SLOW }
    }
    return { ok: false, error: connected ? BAD_ANSWER : NOT_RUNNING }
  }
}

async function readText(response: Response): Promise<string> {
  const chunks: Uint8Array[] = []
  let size = 0
  const reader = response.body?.getReader()
  while (reader) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > MAX_BYTES) {
      await reader.cancel()
      throw new Error('Answer too large')
    }
    chunks.push(value)
  }
  return Buffer.concat(chunks).toString('utf8')
}
