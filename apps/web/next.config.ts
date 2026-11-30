import os from 'node:os'
import type { NextConfig } from 'next'

// The browser always calls /api/* on this site; Next forwards it to the API gateway.
// Websockets (/socket.io) go straight to the gateway port (see src/lib/socket.ts).
const gateway = (process.env.GATEWAY_URL || `http://127.0.0.1:${process.env.GATEWAY_PORT || 8080}`).replace(/\/$/, '')

const nextConfig: NextConfig = {
  poweredByHeader: false,
  transpilePackages: ['@rp/common'],
  // Phones, tablets and kiosks open the dev server by this computer's LAN IP; allow those origins.
  allowedDevOrigins: ['127.0.0.1', '*.local', ...Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4').map((i) => i!.address)],
  env: { NEXT_PUBLIC_GATEWAY_PORT: process.env.GATEWAY_PORT || '8080' },
  // Old short guest links (already printed on table QR stickers and flyers) keep working forever.
  async redirects() {
    return [
      { source: '/m/:slug', destination: '/menu/:slug', permanent: true },
      { source: '/m/:slug/t/:token', destination: '/menu/:slug/table/:token', permanent: true },
      { source: '/o/:token', destination: '/order/:token', permanent: true },
      { source: '/q/:token', destination: '/table/:token', permanent: true },
    ]
  },
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${gateway}/api/:path*` }]
  },
}

export default nextConfig
