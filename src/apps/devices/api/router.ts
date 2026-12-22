import { ApiError, jsonResponse } from '@/lib/api/http'
import {
  createApiRouter,
  pagination,
  readBody,
  requireWrite,
  type ApiRoutes,
} from '@/lib/api/router'

import { DeviceKeyTakenError } from '../db/devices'
import { photoResponse, PhotoError, type processPhoto, type readPhotoUpload } from '../photos'
import {
  deviceCreateSchema,
  deviceIdSchema,
  deviceKeySchema,
  deviceListSchema,
  devicePatchSchema,
  deviceReplaceSchema,
  deviceReportSchema,
} from '../schema'
import type { DevicesRepo } from '../service'
import type { Device } from '../types'

export const DEVICES_API = '/-/devices/api/v1'

export interface DevicesApiDeps {
  repo: Pick<
    DevicesRepo,
    | 'list'
    | 'get'
    | 'getByKey'
    | 'create'
    | 'replace'
    | 'update'
    | 'report'
    | 'delete'
    | 'facets'
    | 'getPhoto'
    | 'setPhoto'
  >
  readPhotoUpload: typeof readPhotoUpload
  processPhoto: typeof processPhoto
}

/** `/-/devices/api/v1/…`: see docs/devices/README.md. Every route needs the central API key. */
export function createDevicesApi({ repo, readPhotoUpload, processPhoto }: DevicesApiDeps) {
  const ok = (request: Request, data: unknown, status = 200) =>
    jsonResponse(request, { data }, { maxAge: 0, cacheable: false, status })
  const deviceNotFound = () => new ApiError(404, 'NOT_FOUND', 'Device not found')

  function deviceId(value: string): number {
    const id = deviceIdSchema.safeParse(value)
    if (!id.success) throw deviceNotFound()
    return id.data
  }
  function deviceKey(value: string): string {
    const key = deviceKeySchema.safeParse(value)
    if (!key.success) {
      throw new ApiError(400, 'BAD_REQUEST', 'Invalid device key', [
        { path: 'key', message: key.error.issues[0].message },
      ])
    }
    return key.data
  }
  async function found<T>(value: Promise<T | null>): Promise<T> {
    const result = await value
    if (result === null) throw deviceNotFound()
    return result
  }

  const routes: ApiRoutes = [
    [
      'devices',
      {
        GET: async ({ request }) => {
          const query = Object.fromEntries(new URL(request.url).searchParams)
          const list = await repo.list(deviceListSchema.parse(query))
          return jsonResponse(
            request,
            { data: list.devices.map(forApi), pagination: pagination(list) },
            { maxAge: 0, cacheable: false },
          )
        },
        POST: async ({ request, scope }) => {
          requireWrite(scope)
          const device = await repo.create(await readBody(request, deviceCreateSchema))
          return ok(request, forApi(device), 201)
        },
      },
    ],
    [
      'devices/by-key/:key',
      {
        GET: async ({ request, params }) =>
          ok(request, forApi(await found(repo.getByKey(deviceKey(params[0]))))),
        PUT: async ({ request, scope, params }) => {
          requireWrite(scope)
          const key = deviceKey(params[0])
          const { device, created } = await repo.report(
            key,
            await readBody(request, deviceReportSchema),
          )
          return ok(request, forApi(device), created ? 201 : 200)
        },
      },
    ],
    [
      'devices/:id',
      {
        GET: async ({ request, params }) =>
          ok(request, forApi(await found(repo.get(deviceId(params[0]))))),
        PUT: async ({ request, scope, params }) => {
          requireWrite(scope)
          const id = deviceId(params[0])
          const device = await found(repo.replace(id, await readBody(request, deviceReplaceSchema)))
          return ok(request, forApi(device))
        },
        PATCH: async ({ request, scope, params }) => {
          requireWrite(scope)
          const id = deviceId(params[0])
          const device = await found(repo.update(id, await readBody(request, devicePatchSchema)))
          return ok(request, forApi(device))
        },
        DELETE: async ({ request, scope, params }) => {
          requireWrite(scope)
          if (!(await repo.delete(deviceId(params[0])))) throw deviceNotFound()
          return ok(request, { deleted: true })
        },
      },
    ],
    [
      'devices/:id/photo',
      {
        GET: async ({ request, params }) => {
          const photo = await repo.getPhoto(deviceId(params[0]))
          if (!photo) throw new ApiError(404, 'NOT_FOUND', 'This device has no photo')
          return photoResponse(request, photo, { Vary: 'Authorization' })
        },
        PUT: async ({ request, scope, params }) => {
          requireWrite(scope)
          const id = deviceId(params[0])
          const photo = await processPhoto(await readPhotoUpload(request))
          if (!(await repo.setPhoto(id, photo))) throw deviceNotFound()
          return ok(request, forApi(await found(repo.get(id))))
        },
        DELETE: async ({ request, scope, params }) => {
          requireWrite(scope)
          const id = deviceId(params[0])
          if (!(await repo.setPhoto(id, null))) throw deviceNotFound()
          return ok(request, forApi(await found(repo.get(id))))
        },
      },
    ],
    ['facets', { GET: async ({ request }) => ok(request, await repo.facets()) }],
  ]

  return createApiRouter({ app: 'devices', routes, mapError })
}

/** With the address of the photo that API clients can open with their key. */
export function forApi(device: Device) {
  if (!device.photo) return device
  const version = encodeURIComponent(device.photo.updatedAt)
  return {
    ...device,
    photo: { ...device.photo, url: `${DEVICES_API}/devices/${device.id}/photo?v=${version}` },
  }
}

function mapError(error: unknown): ApiError | undefined {
  if (error instanceof DeviceKeyTakenError) return new ApiError(409, 'CONFLICT', error.message)
  if (error instanceof PhotoError) return new ApiError(400, 'BAD_REQUEST', error.message)
}
