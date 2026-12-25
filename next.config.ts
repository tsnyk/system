import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { withPayload } from '@payloadcms/next/withPayload'
import type { NextConfig } from 'next'

const dirname = path.dirname(fileURLToPath(import.meta.url))

/**
 * Security headers applied to every response. A script-src CSP is intentionally
 * not set: Next.js and Clerk's UI both rely on inline/runtime scripts, and a
 * broken admin is worse than the marginal gain. Framing, MIME sniffing,
 * referrer leakage and powerful browser features are locked down instead. The camera is allowed
 * for our own pages: Books scans barcodes with it.
 */
const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
  {
    key: 'Permissions-Policy',
    value: 'camera=(self), microphone=(), geolocation=(), payment=(), usb=()',
  },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
  {
    key: 'Content-Security-Policy',
    value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'",
  },
  { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
]

const nextConfig: NextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  // Never copy local data or secrets into the build output.
  // Read from disk by the finance app, so nothing imports it (src/apps/finance/slips/read.ts).
  outputFileTracingIncludes: {
    '/**': ['./node_modules/zxing-wasm/dist/reader/zxing_reader.wasm'],
  },
  outputFileTracingExcludes: { '/**': ['./data/**', './.env*', './.git/**'] },
  reactStrictMode: true,
  // Lets `pnpm dev` be opened from other devices on the local network.
  allowedDevOrigins: ['192.168.1.36', '100.90.1.1', 'localhost', '127.0.0.1'],
  experimental: {
    serverActions: {
      // Global upload ceiling, baked in at build time. Per-app limits (such as
      // MEDIA_MAX_FILE_SIZE_MB, default 10) are enforced at runtime and must stay below it.
      // The reverse proxy in front (Caddy) must allow at least this much too.
      bodySizeLimit: '100mb',
    },
    // The admin upload route (/-/cms/media/upload) passes through src/proxy.ts, which
    // buffers request bodies up to this size (Next.js default: 10 MB). Keep it in step
    // with the server action limit above.
    proxyClientMaxBodySize: '100mb',
  },
  async redirects() {
    // Addresses from before the apps moved below /-, and from when the CMS was a standalone app.
    // They keep API consumers, bookmarks and already published image URLs working.
    return [
      { source: '/public', destination: '/', permanent: false },
      { source: '/customization', destination: '/-/customization', permanent: false },
      {
        source: '/:app(cms|books|items|infrastructure)/:path*',
        destination: '/-/:app/:path*',
        permanent: false,
      },
      { source: '/admin/:path*', destination: '/-/cms/:path*', permanent: false },
      { source: '/api/v1/:path*', destination: '/-/cms/api/v1/:path*', permanent: false },
      {
        source: '/api/media/file/:path*',
        destination: '/-/cms/api/media/file/:path*',
        permanent: false,
      },
    ]
  },
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }]
  },
  webpack: (webpackConfig) => {
    webpackConfig.resolve.extensionAlias = {
      '.cjs': ['.cts', '.cjs'],
      '.js': ['.ts', '.tsx', '.js', '.jsx'],
      '.mjs': ['.mts', '.mjs'],
    }
    return webpackConfig
  },
  turbopack: {
    root: path.resolve(dirname),
  },
}

export default withPayload(nextConfig, { devBundleServerPackages: false })
