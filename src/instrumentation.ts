/**
 * Runs once when the Next.js server starts (not during `next build`).
 *
 * - Validates the environment and exits immediately if it is invalid, so a
 *   misconfigured container never starts serving requests.
 * - Initializes Payload eagerly, which applies pending database migrations
 *   (production) and starts the scheduled-publishing job runner.
 * - Applies the migrations of the books, items, finance and status apps and of the system's settings.
 * - Starts the scheduler of the status app (in development only with STATUS_SCHEDULER=true).
 * - Goes on reading the payment slips that are waiting in the finance app.
 * - Installs graceful-shutdown handlers that close the database pools.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return

  const { getEnv, EnvValidationError } = await import('./lib/env')
  try {
    getEnv()
  } catch (error) {
    if (error instanceof EnvValidationError) {
      console.error(JSON.stringify({ level: 'fatal', msg: error.message }))
      process.exit(1)
    }
    throw error
  }

  if (process.env.NODE_ENV !== 'production') {
    if (getEnv().STATUS_SCHEDULER) (await import('./apps/status/engine')).scheduler.start()
    return
  }

  const [{ getPayload }, { default: config }] = await Promise.all([
    import('payload'),
    import('./apps/cms/payload.config'),
  ])
  const payload = await getPayload({ config })
  payload.logger.info({ msg: 'Payload initialized; migrations applied' })

  const { closeBooksPool, getBooksPool } = await import('./apps/books/db/pool')
  const { closeItemsPool, getItemsPool } = await import('./apps/items/db/pool')
  const { closeFinancePool, getFinancePool } = await import('./apps/finance/db/pool')
  const { closeStatusPool, getStatusPool } = await import('./apps/status/db/pool')
  const { closeSystemPool, getSystemPool } = await import('./system/db')
  await Promise.all([
    getBooksPool(),
    getItemsPool(),
    getFinancePool(),
    getStatusPool(),
    getSystemPool(),
  ])

  // Slips that were still waiting when the server stopped.
  ;(await import('./apps/finance/slips/worker')).readWaitingSlips()

  const { scheduler } = await import('./apps/status/engine')
  if (getEnv().STATUS_SCHEDULER ?? true) scheduler.start()

  let shuttingDown = false
  const shutdown = (signal: string) => {
    if (shuttingDown) return
    shuttingDown = true
    payload.logger.info({ msg: 'Shutting down', signal })
    const force = setTimeout(() => process.exit(0), 10_000)
    force.unref()
    Promise.all([
      payload.db.destroy?.(),
      closeBooksPool(),
      closeItemsPool(),
      closeFinancePool(),
      // Checks that are running may still store what they found.
      scheduler.stop().finally(closeStatusPool),
      closeSystemPool(),
    ])
      .catch(() => undefined)
      .finally(() => process.exit(0))
  }
  process.once('SIGTERM', () => shutdown('SIGTERM'))
  process.once('SIGINT', () => shutdown('SIGINT'))
}
