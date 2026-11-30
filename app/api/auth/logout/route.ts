import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  getAccessTokenCookieName,
  getRefreshTokenCookieName,
  getSessionCookieOptions,
  readCookieFromHeader,
} from "@/lib/session-config";
import { getSessionUser } from "@/lib/auth";
import { 
  revokeSessionByRefreshToken, 
  revokeAllUserSessions 
} from "@/lib/session-service";
import { dbRevokeAllUserSessions } from "@/lib/user-db";
import { getLogoutRedirectUrl, isDevelopmentReadOnlyMode } from "@/lib/environment-policy";

export async function POST(req: Request) {
  let allDevices = false;
  let refreshToken: string | undefined;
  const accessCookieName = getAccessTokenCookieName();
  const refreshCookieName = getRefreshTokenCookieName();

  if (req) {
    try {
      const url = new URL(req.url);
      if (url.searchParams.get("all") === "true") {
        allDevices = true;
      } else {
        const body = await req.json().catch(() => ({}));
        if (body && body.allDevices === true) {
          allDevices = true;
        }
      }

      const cookieHeader = req.headers.get("cookie") || "";
      refreshToken = readCookieFromHeader(cookieHeader, refreshCookieName);
    } catch {
      // Ignored: fallback to standard single-device logout
    }
  }

  if (!refreshToken) {
    try {
      const cookieStore = await cookies();
      refreshToken = cookieStore.get(refreshCookieName)?.value;
    } catch {
      // Handled outside async storage
    }
  }

  const session = await getSessionUser(req);

  // If all-devices logout requested, revoke token version and all sessions
  if (allDevices) {
    if (session?.id) {
      await revokeAllUserSessions(session.id);
      if (!isDevelopmentReadOnlyMode()) {
        await dbRevokeAllUserSessions(session.id);
      }
    }
  } else if (refreshToken) {
    // Single device logout: revoke just this refresh token
    await revokeSessionByRefreshToken(refreshToken);
  }

  const response = NextResponse.json({ 
    success: true, 
    allDevices, 
    redirectTo: getLogoutRedirectUrl() 
  });
  const cookieOpts = {
    ...getSessionCookieOptions(),
    maxAge: 0,
  };

  response.cookies.set(accessCookieName, "", cookieOpts);
  response.cookies.set(refreshCookieName, "", cookieOpts);

  try {
    const cookieStore = await cookies();
    cookieStore.set(accessCookieName, "", cookieOpts);
    cookieStore.set(refreshCookieName, "", cookieOpts);
  } catch {
    // Handled when called outside requestAsyncStorage
  }

  return response;
}
