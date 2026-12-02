import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  isDevelopmentReadOnlyMode,
  isQuickLoginPermitted,
  isSafeTestPoolTarget,
} from "@/lib/environment-policy";
import { getDbPool } from "@/lib/db";
import {
  createDeviceSession,
  createReadOnlyDevSession,
  revokeSessionByRefreshToken,
} from "@/lib/session-service";
import {
  ACCESS_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
  getAccessTokenCookieOptions,
  getRefreshTokenCookieOptions,
  readCookieFromHeader,
} from "@/lib/session-config";

interface QuickLoginPayload {
  role: string;
  branch?: string;
}

interface RoleDefinition {
  systemRole: "ADMIN" | "USER";
  businessRole: string | null;
  scope: "HO" | "BRANCH";
  branch: string;
  name: string;
  nik: string;
  email: string;
}

function sanitizeQuickLoginBranch(rawBranch?: string): string {
  const cleaned = (rawBranch || "BANDUNG").trim().replace(/\s+/g, " ").toUpperCase();
  if (!cleaned || cleaned === "-" || !/^[A-Z0-9 _.-]{2,64}$/.test(cleaned)) {
    return "BANDUNG";
  }
  return cleaned;
}

function buildBranchCodeSlug(branch: string): string {
  if (branch === "CIKOKOL") return "CKL";
  if (branch === "BANDUNG") return "BDG";
  if (branch === "HEAD OFFICE") return "HO";
  const slug = branch.replace(/[^A-Z0-9]/g, "").slice(0, 8);
  return slug || "BR";
}

function buildEmailBranchSlug(branch: string): string {
  return branch.toLowerCase().replace(/[^a-z0-9]+/g, ".").replace(/^\.+|\.+$/g, "") || "bandung";
}

export async function POST(req: Request) {
  // 1. Strict server-side policy check (Fail-closed)
  const permission = isQuickLoginPermitted(req);
  if (!permission.allowed) {
    return NextResponse.json(
      {
        error: "QUICK_LOGIN_FORBIDDEN",
        message: permission.reason || "Quick Login tidak diizinkan di lingkungan ini.",
      },
      { status: 403 }
    );
  }

  try {
    const body: QuickLoginPayload = await req.json().catch(() => ({ role: "" }));
    const rawRole = (body.role || "").trim().toLowerCase();
    const readOnlyMode = isDevelopmentReadOnlyMode();
    let branch = sanitizeQuickLoginBranch(body.branch);
    let resolvedBranchCode: string | null = null;

    if (readOnlyMode && branch !== "HEAD OFFICE") {
      try {
        const pool = getDbPool();
        const branchLookup = await pool.query<{ cabang: string; branch_code: string | null }>(
          `SELECT BTRIM(cabang) AS cabang, COALESCE(to_jsonb(stores)->>'branch_code', NULL) AS branch_code
           FROM stores
           WHERE UPPER(BTRIM(cabang)) = $1 OR UPPER(BTRIM(COALESCE(to_jsonb(stores)->>'branch_code', ''))) = $1
           LIMIT 1`,
          [branch]
        );
        if (branchLookup.rows[0]?.cabang) {
          branch = branchLookup.rows[0].cabang.toUpperCase();
          resolvedBranchCode = branchLookup.rows[0].branch_code;
        }
      } catch {
        // Fallback to requested branch string without failing Quick Login
      }
    }

    const branchCodeSlug = buildBranchCodeSlug(branch);
    const emailBranchSlug = buildEmailBranchSlug(branch);

    // 2. Map requested role to verified specification
    let def: RoleDefinition;

    switch (rawRole) {
      case "sysadmin":
      case "system_admin":
      case "system_administrator":
        def = {
          systemRole: "ADMIN",
          businessRole: null,
          scope: "HO",
          branch: "HEAD OFFICE",
          name: "Dev System Administrator",
          nik: "DEV_ADM01",
          email: "dev.sysadmin@sparta-siaga.local",
        };
        break;

      case "admin":
      case "ho_admin":
      case "admin_ho":
        def = {
          systemRole: "USER",
          businessRole: "admin",
          scope: "HO",
          branch: "HEAD OFFICE",
          name: "Dev Admin HO",
          nik: "DEV_HO01",
          email: "dev.ho.admin@sparta-siaga.local",
        };
        break;

      case "bm":
      case "bnm":
      case "bnm_manajer":
        def = {
          systemRole: "USER",
          businessRole: "bm",
          scope: "BRANCH",
          branch,
          name: `Dev BnM Manajer (${branch})`,
          nik: `DEV_BM_${branchCodeSlug}`,
          email: `dev.bm.${emailBranchSlug}@sparta-siaga.local`,
        };
        break;

      case "bmc":
        def = {
          systemRole: "USER",
          businessRole: "bmc",
          scope: "BRANCH",
          branch,
          name: `Dev BMC (${branch})`,
          nik: `DEV_BMC_${branchCodeSlug}`,
          email: `dev.bmc.${emailBranchSlug}@sparta-siaga.local`,
        };
        break;

      case "bec":
        def = {
          systemRole: "USER",
          businessRole: "bec",
          scope: "BRANCH",
          branch,
          name: `Dev BEC (${branch})`,
          nik: `DEV_BES_${branchCodeSlug}`.replace("_BES_", "_BEC_"),
          email: `dev.bec.${emailBranchSlug}@sparta-siaga.local`,
        };
        break;

      case "bbc":
        def = {
          systemRole: "USER",
          businessRole: "bbc",
          scope: "BRANCH",
          branch,
          name: `Dev BBC (${branch})`,
          nik: `DEV_BBC_${branchCodeSlug}`,
          email: `dev.bbc.${emailBranchSlug}@sparta-siaga.local`,
        };
        break;

      case "bms":
        def = {
          systemRole: "USER",
          businessRole: "bms",
          scope: "BRANCH",
          branch,
          name: `Dev BMS (${branch})`,
          nik: `DEV_BMS_${branchCodeSlug}`,
          email: `dev.bms.${emailBranchSlug}@sparta-siaga.local`,
        };
        break;

      case "bes":
        def = {
          systemRole: "USER",
          businessRole: "bes",
          scope: "BRANCH",
          branch,
          name: `Dev BES (${branch})`,
          nik: `DEV_BES_${branchCodeSlug}`,
          email: `dev.bes.${emailBranchSlug}@sparta-siaga.local`,
        };
        break;

      case "bbs":
        def = {
          systemRole: "USER",
          businessRole: "bbs",
          scope: "BRANCH",
          branch,
          name: `Dev BBS (${branch})`,
          nik: `DEV_BBS_${branchCodeSlug}`,
          email: `dev.bbs.${emailBranchSlug}@sparta-siaga.local`,
        };
        break;

      default:
        return NextResponse.json(
          {
            error: "INVALID_ROLE",
            message: `Role '${body.role}' tidak dikenali. Pilih salah satu dari 9 role resmi SIAGA.`,
          },
          { status: 400 }
        );
    }

    const userId = `usr_${def.nik.toLowerCase()}`;
    const userAgent = req.headers.get("user-agent") || null;
    const ipAddress = req.headers.get("x-forwarded-for") || null;

    // Revoke this browser's previous refresh token only; do not log out all evaluators.
    const cookieHeader = req.headers.get("cookie") || "";
    const previousRefreshToken = readCookieFromHeader(cookieHeader, REFRESH_TOKEN_COOKIE);
    if (previousRefreshToken) {
      await revokeSessionByRefreshToken(previousRefreshToken).catch(() => undefined);
    }

    let sessionResult;
    if (readOnlyMode) {
      // Zero DB writes in Production-ReadOnly Development mode: store session & persona only in memory + signed JWT.
      sessionResult = await createReadOnlyDevSession({
        persona: {
          id: userId,
          nik: def.nik,
          name: def.name,
          email: def.email,
          systemRole: def.systemRole,
          businessRole: def.businessRole,
          scope: def.systemRole === "ADMIN" ? null : def.scope,
          branch: def.systemRole === "ADMIN" || def.scope === "HO" ? null : def.branch,
          branchCode: def.systemRole === "ADMIN" || def.scope === "HO" ? null : resolvedBranchCode,
        },
        userAgent,
        ipAddress,
      });
    } else {
      const pool = getDbPool();
      if (!isSafeTestPoolTarget((pool as unknown as { options?: { connectionString?: string } }).options?.connectionString)) {
        return NextResponse.json({ error: "UNSAFE_DATABASE_TARGET" }, { status: 403 });
      }
      const schema = await pool.query("SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'users' AND column_name = 'sso_status') AS present");
      const hasSsoStatus = schema.rows[0]?.present === true;

      // 3. Upsert synthetic developer user record into isolated database
      const upsert = await pool.query(
        `INSERT INTO users (
          id, nik, name, email, system_role, business_role, scope, branch, status, source${hasSsoStatus ? ", sso_status" : ""}, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'ACTIVE', 'DEVELOPMENT'${hasSsoStatus ? ', NULL' : ''}, NOW(), NOW())
        ON CONFLICT (id) DO UPDATE SET
          nik = EXCLUDED.nik,
          name = EXCLUDED.name,
          email = EXCLUDED.email,
          system_role = EXCLUDED.system_role,
          business_role = EXCLUDED.business_role,
          scope = EXCLUDED.scope,
          branch = EXCLUDED.branch,
          status = 'ACTIVE',
          source = 'DEVELOPMENT',
          ${hasSsoStatus ? "sso_status = NULL," : ""}
          updated_at = NOW()
          WHERE users.source = 'DEVELOPMENT' AND users.nik = EXCLUDED.nik AND users.email = EXCLUDED.email`,
        [
          userId,
          def.nik,
          def.name,
          def.email,
          def.systemRole,
          def.businessRole,
          def.scope,
          def.branch,
        ]
      );

      if (upsert.rowCount !== 1) return NextResponse.json({ error: "TEST_IDENTITY_CONFLICT" }, { status: 409 });

      sessionResult = await createDeviceSession({
        userId,
        userAgent,
        ipAddress,
      });
    }

    if (!sessionResult) {
      return NextResponse.json(
        { error: "SESSION_FAILED", message: "Gagal membuat sesi login developer." },
        { status: 500 }
      );
    }

    // 6. Set secure cookies and respond
    const response = NextResponse.json({
      success: true,
      redirectTo: "/",
      readOnlyMode,
      user: {
        id: userId,
        nik: def.nik,
        name: def.name,
        role: def.businessRole,
        systemRole: def.systemRole,
        scope: def.systemRole === "ADMIN" ? null : def.scope,
        branch: def.systemRole === "ADMIN" || def.scope === "HO" ? null : def.branch,
      },
    });

    response.cookies.set(
      ACCESS_TOKEN_COOKIE,
      sessionResult.accessToken,
      getAccessTokenCookieOptions()
    );
    response.cookies.set(
      REFRESH_TOKEN_COOKIE,
      sessionResult.refreshToken,
      getRefreshTokenCookieOptions()
    );

    try {
      const cookieStore = await cookies();
      cookieStore.set(
        ACCESS_TOKEN_COOKIE,
        sessionResult.accessToken,
        getAccessTokenCookieOptions()
      );
      cookieStore.set(
        REFRESH_TOKEN_COOKIE,
        sessionResult.refreshToken,
        getRefreshTokenCookieOptions()
      );
    } catch {
      // Ignored outside async storage context
    }

    return response;
  } catch (error) {
    console.error("[Quick Login] Unexpected error:", error);
    return NextResponse.json(
      { error: "SERVER_ERROR", message: "Terjadi kesalahan internal server." },
      { status: 500 }
    );
  }
}
