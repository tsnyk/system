import { ApiError, jsonResponse } from '@/lib/api/http'
import { createApiRouter, type ApiHandler } from '@/lib/api/router'

import { fetchTopic } from '../client'
import { TOPICS, type Topic } from '../types'

/** `/-/infrastructure/api/v1/<topic>`: read-only; every request needs the central API key. */
export function createInfrastructureApi() {
  const get =
    (topic: Topic): ApiHandler =>
    async ({ request }) => {
      const result = await fetchTopic(topic)
      if (!result.ok) throw new ApiError(503, 'INTERNAL_ERROR', result.error)
      return jsonResponse(request, { data: result.data }, { maxAge: 0, cacheable: false })
    }

  return createApiRouter({
    app: 'infrastructure',
    routes: TOPICS.map((topic) => [topic, { GET: get(topic) }]),
  })
}
