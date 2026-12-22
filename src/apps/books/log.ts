export type LogFields = Record<string, unknown>
export interface Logger {
  info(event: string, fields?: LogFields): void
  error(event: string, fields?: LogFields): void
}

const QUIET_LEVELS = ['fatal', 'error', 'warn']

/** JSON lines on stdout/stderr, like the rest of the container's logs. */
export const jsonLogger: Logger = {
  info(event, fields) {
    if (QUIET_LEVELS.includes(process.env.LOG_LEVEL ?? 'info')) return
    process.stdout.write(
      `${JSON.stringify({ level: 'info', app: 'books', msg: event, ...fields })}\n`,
    )
  },
  error(event, fields) {
    process.stderr.write(
      `${JSON.stringify({ level: 'error', app: 'books', msg: event, ...fields })}\n`,
    )
  },
}
