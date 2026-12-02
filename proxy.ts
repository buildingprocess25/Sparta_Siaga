import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { verifySession } from './lib/jwt';
import { hasCurrentRefreshEnvironment } from './lib/session-environment';
import {
  isGateRequired,
  hasVerifiedGate,
  isDevelopmentReadOnlyMode,
  isDummyEnvironment,
  isDummyEnvironmentRequested,
  isReadOnlyLoopbackAllowed,
} from './lib/environment-policy';
import { getAccessTokenCookieName, getRefreshTokenCookieName } from './lib/session-config';
import { getAppBasePath, withAppBasePath } from './lib/app-base-path';

const READONLY_ALLOWED_POST_PATHS = new Set([
  '/api/auth/quick-login',
  '/api/auth/refresh',
  '/api/auth/logout',
  '/api/auth/gate-verify',
]);

function isReadOnlyBlockedEndpoint(pathname: string): boolean {
  return (
    pathname === '/internal/sparta/provision' ||
    pathname.startsWith('/api/simulation/') ||
    pathname === '/api/notifications/worker' ||
    pathname === '/api/incidents/expiration' ||
    pathname === '/api/stores/sync' ||
    pathname.startsWith('/api/integrations/')
  );
}

function isDummyBlockedEndpoint(pathname: string, method: string): boolean {
  const upperMethod = method.toUpperCase();
  if (
    pathname === '/internal/sparta/provision' ||
    pathname.startsWith('/api/simulation/') ||
    pathname === '/api/notifications/worker' ||
    pathname === '/api/incidents/expiration' ||
    pathname === '/api/notifications/approval-outbox' ||
    pathname === '/api/stores/sync' ||
    pathname.startsWith('/api/integrations/') ||
    pathname === '/api/admin/users/sync' ||
    pathname === '/api/notifications/push/subscribe' ||
    pathname === '/api/notifications/push/test' ||
    pathname === '/api/aho' ||
    pathname.startsWith('/api/aho/') ||
    pathname === '/api/auth/quick-login' ||
    pathname === '/api/auth/gate-verify' ||
    pathname === '/api/profile/avatar'
  ) {
    return true;
  }
  if (pathname === '/api/admin/email' && upperMethod !== 'GET') {
    return true;
  }
  if (pathname === '/api/admin/testing-mode' && upperMethod !== 'GET') {
    return true;
  }
  return false;
}

export async function proxy(request: NextRequest) {
  const rawPathname = request.nextUrl.pathname;
  const configuredBasePath = getAppBasePath();
  const pathname =
    configuredBasePath && rawPathname.startsWith(`${configuredBasePath}/`)
      ? rawPathname.slice(configuredBasePath.length)
      : configuredBasePath && rawPathname === configuredBasePath
        ? '/'
        : rawPathname;
  const loginPathname = request.nextUrl.basePath ? '/login' : withAppBasePath('/login');

  if (isDummyEnvironment() || isDummyEnvironmentRequested()) {
    if (pathname === '/auth/sso/callback') {
      const ssoDenied = request.nextUrl.clone();
      ssoDenied.pathname = loginPathname;
      ssoDenied.search = '?error=DummyModeSsoDisabled';
      return NextResponse.redirect(ssoDenied);
    }
    if (isDummyBlockedEndpoint(pathname, request.method)) {
      return NextResponse.json(
        {
          error: 'DUMMY_EXTERNAL_SIDE_EFFECT_BLOCKED',
          code: 'DUMMY_EXTERNAL_SIDE_EFFECT_BLOCKED',
          message: 'Operasi ini dinonaktifkan pada Ekosistem Dummy.',
        },
        { status: 403 }
      );
    }
  }

  if (isDevelopmentReadOnlyMode()) {
    if (!isReadOnlyLoopbackAllowed(request)) {
      return NextResponse.json(
        {
          error: 'READ_ONLY_TUNNEL_FORBIDDEN',
          code: 'READ_ONLY_TUNNEL_FORBIDDEN',
          message: 'Mode Development Read-Only hanya diizinkan dari loopback lokal dan melarang ekspos melalui tunnel publik.',
        },
        { status: 403 }
      );
    }

    if (isReadOnlyBlockedEndpoint(pathname)) {
      return NextResponse.json(
        {
          error: 'READ_ONLY_DEV_MODE',
          code: 'READ_ONLY_DEV_MODE',
          message: 'Mode Development Read-Only aktif: operasi tulis, simulasi, provisioning, sinkronisasi, dan worker diblokir.',
        },
        { status: 403 }
      );
    }

    const method = request.method.toUpperCase();
    if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS' && !READONLY_ALLOWED_POST_PATHS.has(pathname)) {
      return NextResponse.json(
        {
          error: 'READ_ONLY_DEV_MODE',
          code: 'READ_ONLY_DEV_MODE',
          message: 'Mode Development Read-Only aktif: perubahan data ke database Production diblokir.',
        },
        { status: 403 }
      );
    }
  }

  if (pathname === '/internal/sparta/provision' && request.method === 'POST') {
    return NextResponse.next();
  }

  // 1. Public and PWA infrastructure assets (Must NEVER be redirected to /login)
  const isPwaOrStatic =
    pathname === '/manifest.webmanifest' ||
    pathname === '/manifest.json' ||
    pathname === '/sw.js' ||
    pathname === '/offline.html' ||
    pathname === '/favicon.ico' ||
    pathname.startsWith('/icons/') ||
    pathname.startsWith('/brand/') ||
    pathname.startsWith('/images/') ||
    pathname.startsWith('/static/') ||
    pathname.startsWith('/_next') ||
    pathname.endsWith('.png') ||
    pathname.endsWith('.jpg') ||
    pathname.endsWith('.jpeg') ||
    pathname.endsWith('.webp') ||
    pathname.endsWith('.svg') ||
    pathname.endsWith('.ico') ||
    pathname.endsWith('.webmanifest');

  const publicPrefixes = [
    '/login',
    '/api/auth/login',
    '/api/auth/quick-login',
    '/api/auth/env-status',
    '/api/auth/refresh',
    '/auth/sso/callback',
    '/api/health/live',
    '/api/health/ready',
    '/api/notifications/worker',
    '/api/integrations/',
  ];

  // Allow unauthenticated GET access to public VAPID key ONLY (RFC 8292 Application Server Key).
  // POST (subscription registration) and DELETE (unsubscription) remain strictly protected by session authentication.
  const isPublicVapidKeyRequest =
    pathname === '/api/notifications/push/subscribe' && request.method === 'GET';

  const machineRoute = pathname === '/api/health/live' || pathname === '/api/health/ready' ||
    pathname === '/api/notifications/worker' || pathname.startsWith('/api/integrations/');
  const gateEntry = pathname === '/login' || pathname === '/api/auth/env-status' || pathname === '/api/auth/gate-verify';
  if (isPwaOrStatic || machineRoute || gateEntry) return NextResponse.next();
  if (isGateRequired(request) && !hasVerifiedGate(request)) {
    if (pathname.startsWith('/api/')) return NextResponse.json({ error: 'GATE_VERIFICATION_REQUIRED' }, { status: 403 });
    const gateLoginUrl = request.nextUrl.clone();
    gateLoginUrl.pathname = loginPathname;
    gateLoginUrl.search = '';
    return NextResponse.redirect(gateLoginUrl);
  }
  if (isPublicVapidKeyRequest || publicPrefixes.some((p) => pathname === p)) return NextResponse.next();

  const sessionToken = request.cookies.get(getAccessTokenCookieName())?.value;
  const refreshToken = request.cookies.get(getRefreshTokenCookieName())?.value;

  // 2. If valid short-lived access token is present, allow immediately
  if (sessionToken) {
    try {
      const payload = await verifySession(sessionToken);
      if (payload && payload.id) {
        return NextResponse.next();
      }
    } catch {
      // Access token expired; fall through to evaluate refresh token
    }
  }

  // 3. If access token is expired or missing but 30-day refresh token exists:
  // Allow pass-through so API routes (via getSessionUser) or client shell (via /api/auth/refresh)
  // can transparently renew the session without an abrupt forced logout.
  if (hasCurrentRefreshEnvironment(refreshToken)) {
    return NextResponse.next();
  }

  // 4. Neither session nor refresh token exists: deny unauthenticated access
  if (pathname.startsWith('/api/')) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const loginUrl = request.nextUrl.clone();
  loginUrl.pathname = loginPathname;
  loginUrl.search = '';
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: [
    /*
     * Match all request paths except static Next.js assets and PWA files:
     */
    '/((?!_next/static|_next/image|favicon.ico|sw.js|manifest.webmanifest|manifest.json|offline.html).*)',
  ],
};
