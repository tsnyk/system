import { photoResponse, PhotoError, processPhoto, readPhotoUpload } from '@/apps/devices/photos'
import { deviceIdSchema } from '@/apps/devices/schema'
import { devicesRepo } from '@/apps/devices/service'
import { isTrustedRequestOrigin } from '@/auth/origin'
import { getSession } from '@/auth/session'
import { ApiError } from '@/lib/api/http'
import { getEnv } from '@/lib/env'

export const runtime = 'nodejs'

type Context = { params: Promise<{ id: string }> }

/** The photo for our own pages; API clients use /-/devices/api/v1/devices/<id>/photo. */
export async function GET(request: Request, { params }: Context): Promise<Response> {
  const denied = await check(request)
  if (denied) return denied
  const id = deviceIdSchema.safeParse((await params).id)
  const photo = id.success ? await devicesRepo.getPhoto(id.data) : null
  return photo ? photoResponse(request, photo) : fail(404, 'This device has no photo.')
}

/** Upload from the device form: multipart field "file". */
export async function PUT(request: Request, { params }: Context): Promise<Response> {
  const denied = await check(request)
  if (denied) return denied
  const id = deviceIdSchema.safeParse((await params).id)
  if (!id.success) return fail(404, 'This device no longer exists.')
  try {
    const photo = await processPhoto(await readPhotoUpload(request))
    if (!(await devicesRepo.setPhoto(id.data, photo)))
      return fail(404, 'This device no longer exists.')
    return Response.json({ ok: true }, { headers: NO_STORE })
  } catch (error) {
    if (error instanceof ApiError) return fail(error.status, error.message)
    if (error instanceof PhotoError) return fail(400, error.message)
    console.error('Saving a device photo failed:', error)
    return fail(500, 'The photo could not be saved. Please try again.')
  }
}

export async function DELETE(request: Request, { params }: Context): Promise<Response> {
  const denied = await check(request)
  if (denied) return denied
  const id = deviceIdSchema.safeParse((await params).id)
  if (!id.success || !(await devicesRepo.setPhoto(id.data, null))) {
    return fail(404, 'This device no longer exists.')
  }
  return Response.json({ ok: true }, { headers: NO_STORE })
}

const NO_STORE = { 'Cache-Control': 'no-store' }

function fail(status: number, error: string) {
  return Response.json({ ok: false, error }, { status, headers: NO_STORE })
}

async function check(request: Request): Promise<Response | null> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    const allowedOrigin = new URL(getEnv().PUBLIC_SERVER_URL).origin
    if (
      !isTrustedRequestOrigin({ allowedOrigin, headers: request.headers, method: request.method })
    ) {
      return fail(403, 'Cross-origin request rejected.')
    }
  }
  const session = await getSession()
  if (session.status === 'signed-out') return fail(401, 'Your session has ended. Sign in again.')
  if (session.status !== 'ok') return fail(403, 'You may not use this system.')
  return null
}
