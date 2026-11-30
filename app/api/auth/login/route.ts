import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import bcrypt from "bcryptjs";
import {
  isDummyEnvironment,
  isGateRequired,
  hasVerifiedGate,
  isDevelopmentReadOnlyMode,
  isProductionEnvironment,
} from "@/lib/environment-policy";
import { dbGetUserByIdentifier } from "@/lib/user-db";
import {
  getAccessTokenCookieName,
  getAccessTokenCookieOptions,
  getRefreshTokenCookieName,
  getRefreshTokenCookieOptions,
} from "@/lib/session-config";
import { canUseLocalPassword } from "@/lib/sparta-identity";
import { createDeviceSession } from "@/lib/session-service";
import { withAppBasePath } from "@/lib/app-base-path";
import {
  checkDummyLoginRateLimit,
  clearDummyLoginFailures,
  extractClientIp,
  hasAnyDummyIdentityMarker,
  isDummyAccountIdentity,
  recordDummyLoginFailure,
  verifyDummyPasswordConstantTime,
} from "@/lib/dummy/dummy-auth";

async function setAuthSessionCookies(
  response: NextResponse,
  accessToken: string,
  refreshToken: string
): Promise<void> {
  const accessCookie = getAccessTokenCookieName();
  const refreshCookie = getRefreshTokenCookieName();
  const accessOpts = getAccessTokenCookieOptions();
  const refreshOpts = getRefreshTokenCookieOptions();

  response.cookies.set(accessCookie, accessToken, accessOpts);
  response.cookies.set(refreshCookie, refreshToken, refreshOpts);

  try {
    const cookieStore = await cookies();
    cookieStore.set(accessCookie, accessToken, accessOpts);
    cookieStore.set(refreshCookie, refreshToken, refreshOpts);
  } catch {
    // Handled when called outside Next.js request async storage
  }
}

async function handleDummyLogin(request: Request, identifier: string, password: string): Promise<NextResponse> {
  if (identifier.length > 128 || password.length > 1024) {
    return NextResponse.json(
      { error: "Format kredensial tidak valid", code: "INVALID_DUMMY_CREDENTIALS" },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const clientIp = extractClientIp(request);
  const rateLimit = checkDummyLoginRateLimit(identifier, clientIp);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        error: rateLimit.reason,
        code: "TOO_MANY_LOGIN_ATTEMPTS",
        retryAfterSeconds: rateLimit.retryAfterSeconds,
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(rateLimit.retryAfterSeconds),
          "Cache-Control": "no-store",
        },
      }
    );
  }

  const user = await dbGetUserByIdentifier(identifier);
  const passwordValid = await verifyDummyPasswordConstantTime(password, user?.passwordHash);

  if (!user || !isDummyAccountIdentity(user) || !passwordValid) {
    recordDummyLoginFailure(identifier, clientIp);
    return NextResponse.json(
      {
        error: "Username/Email atau password dummy tidak valid",
        code: "INVALID_DUMMY_CREDENTIALS",
      },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (user.status !== "ACTIVE") {
    recordDummyLoginFailure(identifier, clientIp);
    return NextResponse.json(
      {
        error: "Akun dummy tidak aktif, hubungi administrator",
        code: "INACTIVE_DUMMY_ACCOUNT",
      },
      { status: 403, headers: { "Cache-Control": "no-store" } }
    );
  }

  clearDummyLoginFailures(identifier);

  const sessionResult = await createDeviceSession({
    userId: user.id,
    userAgent: request.headers.get("user-agent") || null,
    ipAddress: extractClientIp(request),
    tokenVersion: user.tokenVersion || 1,
  });

  if (!sessionResult) {
    return NextResponse.json(
      { error: "Gagal membuat sesi login ekosistem dummy" },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }

  const response = NextResponse.json(
    {
      success: true,
      redirect: withAppBasePath("/"),
      environment: "dummy",
      user: {
        id: user.id,
        nik: user.nik,
        name: user.name,
        systemRole: user.systemRole,
        businessRole: user.businessRole,
        scope: user.scope,
        branch: user.branch,
      },
    },
    { headers: { "Cache-Control": "no-store" } }
  );

  await setAuthSessionCookies(response, sessionResult.accessToken, sessionResult.refreshToken);
  return response;
}

export async function POST(request: Request) {
  if (isDevelopmentReadOnlyMode()) {
    return NextResponse.json(
      {
        error: "Gunakan Quick Login pada mode Development Read-Only.",
        code: "READ_ONLY_DEV_MODE",
      },
      { status: 403 }
    );
  }
  if (!isDummyEnvironment() && isGateRequired(request) && !hasVerifiedGate(request)) {
    return NextResponse.json({ error: "GATE_VERIFICATION_REQUIRED" }, { status: 403 });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const identifier = typeof body?.identifier === "string" ? body.identifier.trim() : "";
    const password = typeof body?.password === "string" ? body.password : "";

    if (!identifier || !password) {
      return NextResponse.json(
        { error: "NIK/Username dan Password wajib diisi" },
        { status: 400 }
      );
    }

    if (isDummyEnvironment()) {
      return await handleDummyLogin(request, identifier, password);
    }

    const isProd = isProductionEnvironment();
    const user = await dbGetUserByIdentifier(identifier);

    if (isProd && user && hasAnyDummyIdentityMarker(user)) {
      return NextResponse.json(
        {
          error: "Akun Ekosistem Dummy tidak dapat digunakan pada environment Production aktual.",
          code: "DUMMY_ACCOUNT_FORBIDDEN_IN_PRODUCTION",
        },
        { status: 403 }
      );
    }

    if (
      isProd &&
      user &&
      (user.ssoStatus === "UAT_PERSONA" ||
        user.email?.endsWith("@sparta-siaga.local") ||
        user.nik?.startsWith("UAT_") ||
        user.id.startsWith("USR-DEMO") ||
        user.id.startsWith("USR-BMS-001") ||
        user.id.startsWith("USR-BM-G001"))
    ) {
      return NextResponse.json(
        {
          error: "Akun pengujian tidak dapat digunakan pada environment Production.",
          code: "UAT_LOGIN_FORBIDDEN_IN_PRODUCTION",
        },
        { status: 403 }
      );
    }

    if (isProd && (!user || !canUseLocalPassword(user.source, true, process.env.SPARTA_LOCAL_LOGIN_TRANSITION_ENABLED === "true"))) {
      return NextResponse.json(
        {
          error: "Autentikasi langsung dengan password dinonaktifkan. Wajib masuk melalui Portal SSO SPARTA.",
          code: "SSO_LOGIN_REQUIRED",
        },
        { status: 403 }
      );
    }

    if (user && !canUseLocalPassword(user.source, isProd, process.env.SPARTA_LOCAL_LOGIN_TRANSITION_ENABLED === "true")) {
      return NextResponse.json({ error: "Akun ini wajib masuk melalui Portal SPARTA (SSO).", code: "SSO_LOGIN_REQUIRED" }, { status: 403 });
    }

    if (user) {
      if (
        user.ssoStatus === "UAT_PERSONA" ||
        user.ssoStatus === "PENDING_SSO_GRANT" ||
        user.email?.endsWith("@sparta-siaga.local") ||
        user.nik?.startsWith("UAT_")
      ) {
        return NextResponse.json(
          {
            error: "Akun ini wajib masuk melalui Portal SPARTA (SSO).",
            code: "SSO_LOGIN_REQUIRED",
          },
          { status: 403 }
        );
      }
    }

    if (!user) {
      return NextResponse.json(
        { error: "Kredensial tidak valid" },
        { status: 401 }
      );
    }

    if (user.status !== "ACTIVE") {
      return NextResponse.json(
        { error: "Akun tidak aktif, hubungi administrator" },
        { status: 403 }
      );
    }

    if (!user.passwordHash) {
      return NextResponse.json(
        { error: "Akun ini harus login menggunakan SSO Corporate" },
        { status: 401 }
      );
    }

    const isValidPassword = await bcrypt.compare(password, user.passwordHash);
    if (!isValidPassword) {
      return NextResponse.json(
        { error: "Kredensial tidak valid" },
        { status: 401 }
      );
    }

    const userAgent = request.headers.get("user-agent") || null;
    const ipAddress = request.headers.get("x-forwarded-for") || null;

    const sessionResult = await createDeviceSession({
      userId: user.id,
      userAgent,
      ipAddress,
      tokenVersion: user.tokenVersion || 1,
    });

    if (!sessionResult) {
      return NextResponse.json(
        { error: "Gagal membuat sesi login perangkat" },
        { status: 500 }
      );
    }

    const response = NextResponse.json({ success: true, redirect: "/" });
    await setAuthSessionCookies(response, sessionResult.accessToken, sessionResult.refreshToken);
    return response;
  } catch (error) {
    console.error("[POST /api/auth/login]", error);
    return NextResponse.json(
      { error: "Terjadi kesalahan server" },
      { status: 500 }
    );
  }
}
