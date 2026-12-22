import { adminAction } from '@/apps/cms/admin/result'
import { uploadFromFormData } from '@/apps/cms/admin/upload'

/**
 * Media upload endpoint for the admin UI. Same logic as `uploadMediaAction`, but as a
 * plain POST so the browser can report upload progress (server actions cannot).
 * Auth is the same `adminAction` check; cross-origin requests are rejected because,
 * unlike server actions, route handlers get no built-in Origin check.
 */
export async function POST(request: Request) {
  const origin = request.headers.get('origin')
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host')
  if (!origin || !host || new URL(origin).host !== host) {
    return Response.json({ ok: false, error: 'Cross-origin request rejected.' }, { status: 403 })
  }

  let formData: FormData
  try {
    formData = await request.formData()
  } catch {
    return Response.json({ ok: false, error: 'Invalid upload.' }, { status: 400 })
  }
  const result = await adminAction((ctx) => uploadFromFormData(ctx, formData))
  return Response.json(result, { status: result.ok ? 200 : 400 })
}
