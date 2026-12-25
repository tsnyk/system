import { ApiError, jsonResponse } from '@/lib/api/http'
import { createApiRouter, readBody, requireWrite, type ApiRoutes } from '@/lib/api/router'
import { z } from 'zod'

import { StatusInputError } from '../errors'
import { historyDaysSchema, idSchema } from '../schema'
import type * as Service from '../service'
import type { Arrangement, Monitor } from '../types'

export type StatusApiDeps = Omit<typeof Service, 'getPublicStatus' | 'getPublicDay'>

/** The service checks the content; here it only has to be an object. */
const body = <T>(request: Request) =>
  readBody(request, z.record(z.string(), z.unknown())) as Promise<unknown> as Promise<T>

/** `/-/status/api/v1/…`: see docs/status/API.md. Every route needs the central API key. */
export function createStatusApi(service: StatusApiDeps) {
  const ok = (request: Request, data: unknown, status = 200) =>
    jsonResponse(request, { data }, { maxAge: 0, cacheable: false, status })

  function idOf(value: string): number {
    const id = idSchema.safeParse(value)
    if (!id.success) throw notFound()
    return id.data
  }
  async function found<T>(value: Promise<T | null>): Promise<T> {
    const result = await value
    if (result === null) throw notFound()
    return result
  }
  /** The routes that incidents and maintenance share. */
  const remove =
    (run: (id: number) => Promise<boolean>): ApiRoutes[number][1][string] =>
    async ({ request, scope, params }) => {
      requireWrite(scope)
      if (!(await run(idOf(params[0])))) throw notFound()
      return ok(request, { deleted: true })
    }

  const routes: ApiRoutes = [
    [
      'summary',
      {
        GET: async ({ request }) => {
          const [monitors, incidents] = await Promise.all([
            service.listMonitors(),
            service.listIncidents(),
          ])
          const count = (status: Monitor['status']) =>
            monitors.filter((monitor) => monitor.status === status).length
          return ok(request, {
            total: monitors.length,
            up: count('up'),
            down: count('down'),
            pending: count('pending'),
            maintenance: count('maintenance'),
            paused: count('paused'),
            openIncidents: incidents.filter((incident) => !incident.resolvedAt).length,
          })
        },
      },
    ],
    [
      'monitors',
      {
        GET: async ({ request, scope }) => {
          const monitors = await service.listMonitors()
          return ok(
            request,
            monitors.map((monitor) => forApi(monitor, scope)),
          )
        },
        POST: async ({ request, scope }) => {
          requireWrite(scope)
          return ok(request, await service.createMonitor(await body(request)), 201)
        },
      },
    ],
    [
      'monitors/:id',
      {
        GET: async ({ request, scope, params }) =>
          ok(request, forApi(await found(service.getMonitor(idOf(params[0]))), scope)),
        PATCH: async ({ request, scope, params }) => {
          requireWrite(scope)
          const id = idOf(params[0])
          return ok(request, await found(service.updateMonitor(id, await body(request))))
        },
        DELETE: remove(service.deleteMonitor),
      },
    ],
    [
      'monitors/:id/history',
      {
        GET: async ({ request, params }) => {
          const query = new URL(request.url).searchParams
          const days = historyDaysSchema.parse(query.get('days') || 90)
          return ok(request, await found(service.getHistory(idOf(params[0]), { days })))
        },
      },
    ],
    [
      'monitors/:id/check',
      {
        POST: async ({ request, scope, params }) => {
          requireWrite(scope)
          return ok(request, await found(service.checkNow(idOf(params[0]))))
        },
      },
    ],
    [
      'categories',
      {
        GET: async ({ request }) => ok(request, await service.listSections()),
        POST: async ({ request, scope }) => {
          requireWrite(scope)
          const { name } = await body<{ name: string }>(request)
          return ok(request, await service.createSection(name), 201)
        },
      },
    ],
    [
      'categories/:id',
      {
        PATCH: async ({ request, scope, params }) => {
          requireWrite(scope)
          const id = idOf(params[0])
          const { name } = await body<{ name: string }>(request)
          return ok(request, await found(service.renameSection(id, name)))
        },
        DELETE: remove(service.deleteSection),
      },
    ],
    [
      'order',
      {
        PUT: async ({ request, scope }) => {
          requireWrite(scope)
          const { groups } = await body<{ groups: Arrangement }>(request)
          await service.arrange(groups)
          return ok(request, { arranged: true })
        },
      },
    ],
    [
      'incidents',
      {
        GET: async ({ request }) => ok(request, await service.listIncidents()),
        POST: async ({ request, scope }) => {
          requireWrite(scope)
          return ok(request, await service.createIncident(await body(request)), 201)
        },
      },
    ],
    [
      'incidents/:id',
      {
        PATCH: async ({ request, scope, params }) => {
          requireWrite(scope)
          const id = idOf(params[0])
          return ok(request, await found(service.updateIncident(id, await body(request))))
        },
        DELETE: remove(service.deleteIncident),
      },
    ],
    [
      'incidents/:id/updates',
      {
        POST: async ({ request, scope, params }) => {
          requireWrite(scope)
          const id = idOf(params[0])
          return ok(request, await found(service.addIncidentUpdate(id, await body(request))), 201)
        },
      },
    ],
    [
      'maintenance',
      {
        GET: async ({ request }) => ok(request, await service.listMaintenance()),
        POST: async ({ request, scope }) => {
          requireWrite(scope)
          return ok(request, await service.createMaintenance(await body(request)), 201)
        },
      },
    ],
    [
      'maintenance/:id',
      {
        PATCH: async ({ request, scope, params }) => {
          requireWrite(scope)
          const id = idOf(params[0])
          return ok(request, await found(service.updateMaintenance(id, await body(request))))
        },
        DELETE: remove(service.deleteMaintenance),
      },
    ],
  ]

  return createApiRouter({ app: 'status', routes, mapError })
}

const notFound = () => new ApiError(404, 'NOT_FOUND', 'Not found')

/** Who knows the address of a push monitor can change its status, so a read key does not get it. */
function forApi(monitor: Monitor, scope: string) {
  if (scope === 'write') return monitor
  const { pushToken: _, ...rest } = monitor
  return rest
}

function mapError(error: unknown): ApiError | undefined {
  if (!(error instanceof StatusInputError)) return undefined
  const details = error.field ? [{ path: error.field, message: error.message }] : undefined
  return new ApiError(400, 'BAD_REQUEST', error.message, details)
}
