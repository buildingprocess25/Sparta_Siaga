import { fileURLToPath } from 'node:url';
import { validateRuntimeEnvironmentConsistency } from './lib/runtime-env-consistency.mjs';

const envConsistency = validateRuntimeEnvironmentConsistency(process.env);
const appBasePath = envConsistency.appBasePath;
const isDummyBuild = envConsistency.isDummy;

/** @type {import('next').NextConfig} */
const nextConfig = {
  ...(appBasePath ? { basePath: appBasePath } : {}),
  allowedDevOrigins: [
    'xt46b973-3004.asse.devtunnels.ms',
  ],
  reactStrictMode: false, // Prevents double rendering on Leaflet map instances
  poweredByHeader: false,
  devIndicators: false,
  output: 'standalone',
  outputFileTracingExcludes: {
    '*': [
      'tests/**/*',
      'docs/**/*',
      'artifacts/**/*',
      'scratch/**/*',
      'backups/**/*',
      'graphify-out/**/*',
      'public/simulasi-uat/**/*',
      'public/uploads/**/*',
      'storage/**/*',
      'storage-dummy/**/*',
      'database/dummy/bundles/siaga_dummy_seed.sql',
    ],
  },
  turbopack: {
    root: fileURLToPath(new URL('.', import.meta.url)),
  },
  async headers() {
    const baseHeaders = [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=(self)' },
        ],
      },
      {
        source: '/api/:path*',
        headers: [
          { key: 'Cache-Control', value: 'no-store, max-age=0' },
        ],
      },
      {
        source: '/manifest.webmanifest',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=0, must-revalidate' },
        ],
      },
      {
        source: '/manifest.json',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=0, must-revalidate' },
        ],
      },
    ];

    if (!isDummyBuild) {
      baseHeaders.push({
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Service-Worker-Allowed', value: '/' },
        ],
      });
    }

    return baseHeaders;
  },
  async rewrites() {
    return [
      {
        source: '/manifest.json',
        destination: '/manifest.webmanifest',
      },
    ];
  },
};

export default nextConfig;
