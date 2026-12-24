import type { FinanceResult } from '../types'

/** The result of an action, also when the server cannot be reached. */
export async function attempt<T>(action: Promise<FinanceResult<T>>): Promise<FinanceResult<T>> {
  try {
    return await action
  } catch {
    return { ok: false, error: 'Could not reach the server. Try again.' }
  }
}
