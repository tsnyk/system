'use client'

import { useRef, useState } from 'react'

import { checkIsbnAction, type IsbnCheckResult } from '../actions'
import { stripIsbnFormatting, validateIsbn } from '../isbn'

export interface CheckProblem {
  /** `invalid`: the input is wrong. `failed`: there was no answer, trying again can help. */
  kind: 'invalid' | 'failed' | 'signed-out'
  message: string
}

/** What to tell when an action gave no answer; `null` means that the server was not reached. */
export const failure = (answer: { error: string; signedOut?: true } | null): CheckProblem => ({
  kind: answer?.signedOut ? 'signed-out' : 'failed',
  message: answer?.error ?? 'Could not reach the server. Try again.',
})

/** The ISBN field of a "do I have this book?" page: a complete number is checked by itself. */
export function useIsbnCheck() {
  const [text, setText] = useState('')
  const [result, setResult] = useState<IsbnCheckResult | null>(null)
  const [problem, setProblem] = useState<CheckProblem | null>(null)
  const [busy, setBusy] = useState(false)
  /** the number asked for last; answers to earlier ones are ignored */
  const latest = useRef<string | null>(null)

  const check = async (value: string, finished: boolean) => {
    setText(value)
    setProblem(null)
    // The first ten digits of an ISBN-13 can look like an ISBN-10: wait for the rest, or for Enter.
    const partial = !finished && /^97[89]\d{7}$/.test(stripIsbnFormatting(value))
    const isbn13 = partial ? null : validateIsbn(value).isbn13
    if (isbn13 && isbn13 === latest.current) return
    latest.current = isbn13
    setResult(null)
    setBusy(isbn13 !== null)
    if (!isbn13) return
    const answer = await checkIsbnAction(isbn13).catch(() => null)
    if (latest.current !== isbn13) return
    setBusy(false)
    if (answer?.ok) return setResult(answer.data)
    latest.current = null
    setProblem(failure(answer))
  }

  /** Asks again about the number on the screen, whose answer stays until the new one is there. */
  const refresh = async () => {
    const isbn13 = latest.current
    if (!isbn13) return
    const answer = await checkIsbnAction(isbn13).catch(() => null)
    if (answer?.ok && latest.current === isbn13) setResult(answer.data)
  }

  return {
    text,
    result,
    problem,
    busy,
    refresh,
    change: (value: string) => void check(value, false),
    /** Enter: explains a wrong number, and checks one that was not checked yet. */
    submit: () => {
      const { valid, validationMessage } = validateIsbn(text)
      if (!valid) setProblem({ kind: 'invalid', message: validationMessage })
      else if (!result && !busy) void check(text, true)
    },
  }
}
