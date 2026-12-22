import config from '@payload-config'
import { getPayload } from 'payload'

import { getSystemApiKeys } from '@/lib/api/keys'
import { getEnv } from '@/lib/env'

import { createContentApi, type ContentApiConfig } from './router'

function getContentApiConfig(): ContentApiConfig {
  const env = getEnv()
  const keys = getSystemApiKeys()
  return {
    baseUrl: env.PUBLIC_SERVER_URL,
    readSecrets: [...keys.read, ...keys.write],
    previewSecrets: keys.preview,
    rateLimitPerMinute: env.SYSTEM_API_RATE_LIMIT_PER_MINUTE,
    authFailuresPerMinute: env.SYSTEM_API_AUTH_FAILURES_PER_MINUTE,
    cacheMaxAge: env.CMS_API_CACHE_MAX_AGE,
  }
}

let loggerPromise: Promise<{ info: (o: object) => void; error: (o: object) => void }> | undefined

const getPayloadInstance = () => getPayload({ config })

/** Singleton handler shared by every /-/cms/api/v1 request. */
export const handleContentApiRequest = createContentApi({
  getPayload: getPayloadInstance,
  getConfig: getContentApiConfig,
  logger: {
    info: (obj) => {
      loggerPromise ??= getPayloadInstance().then((p) => p.logger)
      void loggerPromise.then((logger) => logger.info(obj))
    },
    error: (obj) => {
      loggerPromise ??= getPayloadInstance().then((p) => p.logger)
      void loggerPromise.then((logger) => logger.error(obj))
    },
  },
})
