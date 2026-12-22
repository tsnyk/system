import { BRANDING_IMAGES, getBrandingImage, type BrandingImage } from '@/system/branding'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** The system's own icon and favicon. Public, because the sign-in page shows them too. */
export async function GET(_request: Request, { params }: { params: Promise<{ image: string }> }) {
  const { image } = await params
  const data = BRANDING_IMAGES.includes(image as BrandingImage)
    ? await getBrandingImage(image as BrandingImage)
    : null
  if (!data) return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } })
  return new Response(new Uint8Array(data), {
    headers: {
      'Content-Type': 'image/png',
      // The address changes with the image (?v=…).
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  })
}
