import type { Probe } from '../types'

import { withConnection } from './connection'
import { certificateProblem, down, endsIn, explain, integer, ProbeError, up } from './shared'

export const tlsCertificate: Probe = (config, { signal }) =>
  withConnection(
    // Invalid certificates are let in first, so that their end can still be shown.
    { ...config, ignoreTlsErrors: true },
    signal,
    async ({ elapsed, certError, certExpiresAt }) => {
      const latency = elapsed()
      // Node sometimes gives only the code here, not an error.
      if (certError) {
        const error = typeof certError === 'string' ? { code: certError } : certError
        return down(latency, explain(error))
      }
      if (!certExpiresAt) throw new ProbeError('The server showed no certificate')
      const problem = certificateProblem(certExpiresAt, integer(config, 'certWarnDays'))
      return problem ? down(latency, problem) : up(latency, `Certificate ${endsIn(certExpiresAt)}`)
    },
    { tls: true },
  )
