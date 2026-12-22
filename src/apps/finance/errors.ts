import { ZodError } from 'zod'

/** The message is meant for the user. */
export class FinanceError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'FinanceError'
  }
}

/** What to tell the user, or null when the error is not theirs to know. */
export function userMessage(error: unknown): string | null {
  if (error instanceof FinanceError) return error.message
  if (error instanceof ZodError) return error.issues[0]?.message ?? 'Check what you entered.'
  const { code, constraint } = (error ?? {}) as { code?: unknown; constraint?: unknown }
  if (code === '23505' && constraint === 'categories_name_key') {
    return 'There is already a category with this name.'
  }
  if (code === '23503') return 'The account or category no longer exists.'
  return null
}

/**
 * JSON line like the rest of the container's logs. Leaves the message out: it can quote values,
 * and those are bank data.
 */
export function logError(msg: string, error: unknown) {
  const { name, code } = (error ?? {}) as { name?: unknown; code?: unknown }
  const at =
    error instanceof Error
      ? error.stack?.match(/^\s+at .*$/gm)?.map((line) => line.trim())
      : undefined
  process.stderr.write(
    `${JSON.stringify({ level: 'error', app: 'finance', msg, err: String(name), code, at: at?.slice(0, 3) })}\n`,
  )
}
