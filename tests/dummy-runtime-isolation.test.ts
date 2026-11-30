import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import { loadDummyMasterFixture } from "../lib/dummy/dummy-master-fixture";
import {
  clearDummyLoginFailures,
  isDummyAccountIdentity,
  resetDummyLoginRateLimiter,
} from "../lib/dummy/dummy-auth";
import {
  getAppBasePath,
  normalizeAppBasePath,
  withAppBasePath,
} from "../lib/app-base-path";
import {
  getActiveSessionEnvironmentTag,
  getLogoutRedirectUrl,
  getSpartaEnvironment,
  isDummyEnvironment,
  isQuickLoginPermitted,
  isSimulationAllowed,
  isTestBrowserEnvironment,
  validateProductionDatabaseAccess,
} from "../lib/environment-policy";
import {
  getJwtSecret,
  getRuntimeConfig,
  validateDummyRuntimeConfig,
  validateVapidCredentials,
} from "../lib/runtime-config";
import {
  closeDbPool,
  getDummyDbPool,
  getIsolatedDbPool,
  getOperationalDbPool,
  getProductionDbPool,
  getProductionReadOnlyDbPool,
  setTestingModeActiveSync,
  verifyDummyRuntimeConnection,
} from "../lib/db";
import {
  DUMMY_ACCESS_TOKEN_COOKIE,
  DUMMY_REFRESH_TOKEN_COOKIE,
  getAccessTokenCookieName,
  getRefreshTokenCookieName,
  getSessionCookieOptions,
} from "../lib/session-config";
import { canUseSessionIdentity, hasCurrentRefreshEnvironment } from "../lib/session-environment";
import { signSession, verifySession } from "../lib/jwt";
import { getSessionUser } from "../lib/auth";
import {
  ensureUserSessionsTable,
  generateRefreshToken,
  hashToken,
  rotateDeviceSession,
} from "../lib/session-service";
import { POST as loginPost } from "../app/api/auth/login/route";
import { POST as logoutPost } from "../app/api/auth/logout/route";
import { POST as quickLoginPost } from "../app/api/auth/quick-login/route";
import { GET as ssoCallbackGet } from "../app/auth/sso/callback/route";
import { GET as envStatusGet } from "../app/api/auth/env-status/route";
import { GET as adminEmailGet, POST as adminEmailPost } from "../app/api/admin/email/route";
import {
  GET as pushSubscribeGet,
  POST as pushSubscribePost,
  DELETE as pushSubscribeDelete,
} from "../app/api/notifications/push/subscribe/route";
import { POST as pushTestPost } from "../app/api/notifications/push/test/route";
import { POST as storeSyncPost } from "../app/api/stores/sync/route";
import { POST as spartaProvisionPost } from "../app/internal/sparta/provision/route";
import { GET as userSyncGet, POST as userSyncPost } from "../app/api/admin/users/sync/route";
import { GET as ahoGet } from "../app/api/aho/route";
import { GET as ahoStoreGet } from "../app/api/aho/stores/[storeCode]/route";
import { POST as avatarPost } from "../app/api/profile/avatar/route";
import { GET as workerGet, POST as workerPost } from "../app/api/notifications/worker/route";
import { POST as expirationPost } from "../app/api/incidents/expiration/route";
import { POST as outboxPost } from "../app/api/notifications/approval-outbox/route";
import {
  sendAdminTestEmail,
  sendEmergencyEmail,
  sendHoApprovalNotificationEmail,
  getEmailTransporter,
} from "../lib/email-service";
import { ReportDistributionService } from "../lib/distribution-service";
import {
  dispatchEarthquakePushNotifications,
  sendSinglePushNotification,
} from "../lib/web-push-service";
import { syncMasterStores } from "../lib/store-sync";
import { getOrLoadMasterStores, invalidateMasterStoresCache } from "../lib/store-master-loader";
import { branchMasterEnabled } from "../lib/sparta-rollout";
import { portalStoresEnabled } from "../lib/sparta-master-contract";
import { getMaintenanceDbPool } from "../lib/maintenance-aho-db";
import { getExternalSystemConfig } from "../lib/external-systems-config";
import { authenticateIntegrationRequest } from "../lib/integration-auth";
import { getPrivateStoragePaths } from "../lib/storage-config";
import { getProgressPhotoFile } from "../lib/progress-storage";
import {
  processEarthquakeAlertsAndReports,
  runAutonomousDisasterCycle,
  runAutonomousStoreSyncCycle,
} from "../lib/server-daemon";
import { getTestingModeState, setTestingModeState } from "../lib/testing-mode-service";
import { ensureCompletionApprovalTables } from "../lib/completion-approval-service";
import { ensureEstimationRoutesTable } from "../lib/estimation-service";
import { dbInitEstimationsTable } from "../lib/estimation-db";
import { ensureMilestoneTables } from "../lib/milestone-service";
import { ensureProgressTables } from "../lib/progress-service";
import { ensureLifecycleSchema } from "../lib/report-lifecycle-service";
import { dbGetUserById, dbGetUserByIdentifier } from "../lib/user-db";
import { canActOnReport, canViewReport } from "../lib/report-permissions";
import { hasAdminCapability } from "../lib/permission-service";
import { proxy } from "../proxy";
import { NextRequest } from "next/server";
import type { IncidentRecord } from "../types/incident";

const ENV_KEYS = [
  "NODE_ENV",
  "APP_ENV",
  "SPARTA_ENVIRONMENT",
  "SPARTA_DUMMY_MODE",
  "SPARTA_DEV_DATA_MODE",
  "DATABASE_URL",
  "SPARTA_DUMMY_DATABASE_URL",
  "SPARTA_ISOLATED_TEST_DATABASE_URL",
  "SPARTA_PRODUCTION_READONLY_DATABASE_URL",
  "JWT_SECRET",
  "SPARTA_DUMMY_JWT_SECRET",
  "SPARTA_INTERNAL_WORKER_SECRET",
  "PRIVATE_STORAGE_ROOT",
  "SPARTA_DUMMY_PRIVATE_STORAGE_ROOT",
  "NEXT_PUBLIC_APP_BASE_PATH",
  "SPARTA_APP_BASE_PATH",
  "NEXT_PUBLIC_SPARTA_ENVIRONMENT",
  "SPARTA_BRANCH_MASTER_ENABLED",
  "STORE_MASTER_SOURCE",
  "SMTP_HOST",
  "EMAIL_NOTIFICATIONS_ENABLED",
  "MAINTENANCE_AHO_DATABASE_URL",
  "NEXT_PUBLIC_BMS_SYSTEM_URL",
  "NEXT_PUBLIC_BES_SYSTEM_URL",
  "SPARTA_LOCAL_LOGIN_TRANSITION_ENABLED",
] as const;

const DUMMY_DB_URL = "postgresql://siaga_dummy_app:dummypass@103.127.99.241:5432/siaga_dummy?sslmode=require";
const ACTUAL_DB_URL = "postgresql://siaga_prod:prodpass@103.127.99.241:5432/siaga?sslmode=require";
const AIVEN_DB_URL = "postgresql://avnadmin:aivenpass@pg-dev.aivencloud.com:25060/sparta_siaga_isolated?sslmode=require";
const DUMMY_JWT_SECRET = "dummy-jwt-secret-only-32-chars-minimum-ok-01";
const ACTUAL_JWT_SECRET = "actual-prod-jwt-secret-only-32-chars-min-ok-99";
const TEST_BCRYPT_HASH = bcrypt.hashSync("DummyMentorTest!2026", 4);

async function withEnv<T>(
  overrides: Partial<Record<(typeof ENV_KEYS)[number], string | undefined>>,
  fn: () => Promise<T>
): Promise<T> {
  const backup: Record<string, string | undefined> = {};
  for (const key of ENV_KEYS) {
    backup[key] = process.env[key];
    if (key in overrides) {
      const val = overrides[key];
      if (val === undefined) delete (process.env as Record<string, string | undefined>)[key];
      else (process.env as Record<string, string | undefined>)[key] = val;
    }
  }
  resetDummyLoginRateLimiter();
  setTestingModeActiveSync(false);
  invalidateMasterStoresCache();

  try {
    return await fn();
  } finally {
    await closeDbPool();
    setTestingModeActiveSync(false);
    resetDummyLoginRateLimiter();
    invalidateMasterStoresCache();
    for (const key of ENV_KEYS) {
      if (backup[key] === undefined) delete (process.env as Record<string, string | undefined>)[key];
      else (process.env as Record<string, string | undefined>)[key] = backup[key];
    }
  }
}

function makeDummyBaseEnv(
  extra: Partial<Record<(typeof ENV_KEYS)[number], string | undefined>> = {}
): Partial<Record<(typeof ENV_KEYS)[number], string | undefined>> {
  return {
    NODE_ENV: "production",
    APP_ENV: undefined,
    SPARTA_ENVIRONMENT: "dummy",
    SPARTA_DUMMY_MODE: undefined,
    SPARTA_DEV_DATA_MODE: undefined,
    DATABASE_URL: undefined,
    SPARTA_ISOLATED_TEST_DATABASE_URL: undefined,
    SPARTA_PRODUCTION_READONLY_DATABASE_URL: undefined,
    JWT_SECRET: undefined,
    SPARTA_INTERNAL_WORKER_SECRET: undefined,
    PRIVATE_STORAGE_ROOT: undefined,
    SPARTA_DUMMY_DATABASE_URL: DUMMY_DB_URL,
    SPARTA_DUMMY_JWT_SECRET: DUMMY_JWT_SECRET,
    SPARTA_DUMMY_PRIVATE_STORAGE_ROOT: "/var/lib/sparta-siaga-dummy/storage",
    NEXT_PUBLIC_APP_BASE_PATH: "/pengujian",
    SPARTA_APP_BASE_PATH: "/pengujian",
    NEXT_PUBLIC_SPARTA_ENVIRONMENT: "dummy",
    ...extra,
  };
}

function createMockDummyPool(options: { includeActualUsers?: boolean; includeStores?: boolean } = {}) {
  const fixture = loadDummyMasterFixture();
  const sqlLog: string[] = [];
  const sessions = new Map<
    string,
    {
      id: string;
      user_id: string;
      refresh_token_hash: string;
      previous_refresh_token_hash: string | null;
      previous_token_expires_at: string | null;
      current_token_encrypted: string | null;
      device_type: string;
      user_agent: string | null;
      ip_address: string | null;
      token_version: number;
      is_revoked: boolean;
      created_at: string;
      last_used_at: string;
      expires_at: string;
    }
  >();

  // 38-table user rows WITHOUT Portal columns (sso_status, branch_code, last_provisioned_at, pending_portal_branch)
  const usersById = new Map<string, Record<string, unknown>>();
  for (const acc of fixture.accounts) {
    usersById.set(acc.id, {
      id: acc.id,
      external_user_id: null,
      nik: acc.nik,
      name: acc.name,
      email: acc.email,
      system_role: acc.systemRole,
      business_role: acc.businessRole,
      scope: acc.scope,
      branch: acc.branch,
      status: acc.id === "usr_dummy_bbc_manado" ? "INACTIVE" : "ACTIVE",
      source: "LOCAL",
      password_hash: TEST_BCRYPT_HASH,
      avatar_url: null,
      token_version: 1,
      created_at: "2026-11-30T00:00:00.000Z",
      updated_at: "2026-11-30T00:00:00.000Z",
    });
  }

  if (options.includeActualUsers) {
    usersById.set("usr_actual_emp_01", {
      id: "usr_actual_emp_01",
      external_user_id: "sparta-portal-999",
      nik: "2024001",
      name: "Karyawan Aktual",
      email: "karyawan@alfamart.co.id",
      system_role: "USER",
      business_role: "bmc",
      scope: "BRANCH",
      branch: "BANDUNG",
      status: "ACTIVE",
      source: "LOCAL",
      password_hash: TEST_BCRYPT_HASH,
      token_version: 1,
      created_at: "2026-11-30T00:00:00.000Z",
      updated_at: "2026-11-30T00:00:00.000Z",
    });
    usersById.set("usr_sysadmin_01", {
      id: "usr_sysadmin_01",
      external_user_id: null,
      nik: "ADM001",
      name: "System Admin Aktual",
      email: "siaga@admin.com",
      system_role: "ADMIN",
      business_role: null,
      scope: "HO",
      branch: null,
      status: "ACTIVE",
      source: "LOCAL",
      password_hash: TEST_BCRYPT_HASH,
      token_version: 1,
      created_at: "2026-11-30T00:00:00.000Z",
      updated_at: "2026-11-30T00:00:00.000Z",
    });
  }

  const runQuery = async (sql: string, params: unknown[] = []) => {
    const trimmed = sql.trim();
    sqlLog.push(trimmed);

    if (/^(BEGIN|COMMIT|ROLLBACK)/i.test(trimmed)) {
      return { rows: [], rowCount: 0 };
    }

    if (trimmed.includes("SELECT * FROM users") && trimmed.includes("WHERE id = $1")) {
      const row = usersById.get(String(params[0]));
      return { rows: row ? [row] : [], rowCount: row ? 1 : 0 };
    }

    if (trimmed.includes("SELECT * FROM users") && trimmed.includes("LOWER(nik) = LOWER($1)")) {
      const needle = String(params[0] || "").trim().toLowerCase();
      for (const row of usersById.values()) {
        if (
          String(row.nik || "").toLowerCase() === needle ||
          String(row.id || "").toLowerCase() === needle ||
          String(row.email || "").toLowerCase() === needle ||
          (row.external_user_id && String(row.external_user_id).toLowerCase() === needle)
        ) {
          return { rows: [row], rowCount: 1 };
        }
      }
      return { rows: [], rowCount: 0 };
    }

    if (trimmed.startsWith("INSERT INTO user_sessions")) {
      const [id, userId, hash, encrypted, deviceType, userAgent, ipAddress, tokenVersion, expiresAt] = params;
      sessions.set(String(id), {
        id: String(id),
        user_id: String(userId),
        refresh_token_hash: String(hash),
        previous_refresh_token_hash: null,
        previous_token_expires_at: null,
        current_token_encrypted: String(encrypted),
        device_type: String(deviceType),
        user_agent: userAgent ? String(userAgent) : null,
        ip_address: ipAddress ? String(ipAddress) : null,
        token_version: Number(tokenVersion),
        is_revoked: false,
        created_at: new Date().toISOString(),
        last_used_at: new Date().toISOString(),
        expires_at: String(expiresAt),
      });
      return { rows: [], rowCount: 1 };
    }

    if (trimmed.includes("FROM user_sessions") && trimmed.includes("WHERE refresh_token_hash = $1")) {
      const hash = String(params[0]);
      const match = Array.from(sessions.values()).find(
        (s) => s.refresh_token_hash === hash || s.previous_refresh_token_hash === hash
      );
      return { rows: match ? [match] : [], rowCount: match ? 1 : 0 };
    }

    if (trimmed.includes("UPDATE user_sessions") && trimmed.includes("SET is_revoked = TRUE")) {
      const tokenHash = String(params[0]);
      let updated = 0;
      for (const sess of sessions.values()) {
        if (sess.refresh_token_hash === tokenHash || sess.previous_refresh_token_hash === tokenHash || sess.user_id === tokenHash) {
          sess.is_revoked = true;
          updated++;
        }
      }
      return { rows: [], rowCount: updated };
    }

    if (trimmed.includes("FROM stores") && trimmed.includes("kode_toko")) {
      if (!options.includeStores) return { rows: [], rowCount: 0 };
      return {
        rows: fixture.stores.map((s) => ({
          id: s.id,
          kode_toko: s.kodeToko,
          nama_toko: s.namaToko,
          cabang: s.cabang,
          alamat: s.alamat,
          latitude: s.latitude,
          longitude: s.longitude,
          fr_type: s.frType,
          branch_emergency_contact: s.branchEmergencyContact,
        })),
        rowCount: fixture.stores.length,
      };
    }

    return { rows: [], rowCount: 0 };
  };

  const pool = {
    query: runQuery,
    connect: async () => ({
      query: runQuery,
      release: () => {},
    }),
    end: async () => {},
  };

  return { pool, sessions, sqlLog };
}

test("A.1 Routing environment & database pool dummy terisolasi penuh tanpa membutuhkan atau fallback ke DB aktual/Aiven", async () => {
  await withEnv(makeDummyBaseEnv(), async () => {
    const config = validateDummyRuntimeConfig();
    assert.equal(config.databaseUrl, DUMMY_DB_URL);
    assert.equal(config.jwtSecret, DUMMY_JWT_SECRET);
    assert.equal(getSpartaEnvironment(), "dummy");
    assert.equal(isDummyEnvironment(), true);
    assert.equal(getActiveSessionEnvironmentTag(), "dummy");
    assert.equal(isSimulationAllowed(), false);
    assert.equal(isTestBrowserEnvironment(), false);
    assert.equal(isQuickLoginPermitted().allowed, false);
    assert.equal(validateProductionDatabaseAccess().allowed, false);
    assert.equal(getLogoutRedirectUrl(), "/pengujian/login");
    assert.doesNotThrow(() => validateVapidCredentials(process.env, "production"));

    // Semua pool non-dummy wajib gagal keras
    assert.throws(() => getProductionDbPool(), /FATAL_DATABASE_SAFETY_VIOLATION/);
    assert.throws(() => getIsolatedDbPool(), /FATAL_DATABASE_SAFETY_VIOLATION/);
    assert.throws(() => getProductionReadOnlyDbPool(), /FATAL_DATABASE_SAFETY_VIOLATION/);

    // testing_mode=true tidak boleh mengubah routing dummy
    setTestingModeActiveSync(true);
    const dummyPool = getOperationalDbPool();
    assert.equal(dummyPool, getDummyDbPool());

    // verifyDummyRuntimeConnection wajib menerima siaga_dummy_app dan menolak role/DB salah
    const validAudit = await verifyDummyRuntimeConnection(
      {
        query: async (sql: string) => {
          if (sql.includes("FROM pg_roles")) {
            return { rows: [{ db_name: "siaga_dummy", db_user: "siaga_dummy_app", is_superuser: false }] };
          }
          return { rows: [{ has_schema_create: false, has_migration_ledger_write: false }] };
        },
      },
      "siaga_dummy"
    );
    assert.equal(validAudit.dbUser, "siaga_dummy_app");

    await assert.rejects(
      () =>
        verifyDummyRuntimeConnection(
          {
            query: async () => ({
              rows: [{ db_name: "siaga_dummy", db_user: "siaga_dummy_migrator", is_superuser: false }],
            }),
          },
          "siaga_dummy"
        ),
      /siaga_dummy_app/
    );

    await assert.rejects(
      () =>
        verifyDummyRuntimeConnection(
          {
            query: async (sql: string) =>
              sql.includes("FROM pg_roles")
                ? { rows: [{ db_name: "siaga_dummy", db_user: "siaga_dummy_app", is_superuser: false }] }
                : { rows: [{ has_schema_create: true, has_migration_ledger_write: false }] },
          },
          "siaga_dummy"
        ),
      /CREATE/
    );
  });
});

test("A.2 Penolakan fallback: SPARTA_DUMMY_DATABASE_URL kosong, target siaga/migrator/Aiven, atau reuse JWT_SECRET ditolak", async () => {
  await withEnv(makeDummyBaseEnv({ SPARTA_DUMMY_DATABASE_URL: undefined, DATABASE_URL: ACTUAL_DB_URL }), async () => {
    assert.throws(() => getRuntimeConfig(), /SPARTA_DUMMY_DATABASE_URL/);
    assert.throws(() => getDummyDbPool(), /FATAL_DUMMY_DB_GUARD/);
  });

  await withEnv(makeDummyBaseEnv({ SPARTA_DUMMY_DATABASE_URL: ACTUAL_DB_URL }), async () => {
    assert.throws(() => getDummyDbPool(), /DILARANG/);
  });

  await withEnv(makeDummyBaseEnv({ SPARTA_DUMMY_DATABASE_URL: AIVEN_DB_URL }), async () => {
    assert.throws(() => getDummyDbPool(), /ditolak/);
  });

  await withEnv(
    makeDummyBaseEnv({
      SPARTA_DUMMY_DATABASE_URL: "postgresql://siaga_dummy_migrator:pass@103.127.99.241:5432/siaga_dummy?sslmode=require",
    }),
    async () => {
      assert.throws(() => getDummyDbPool(), /siaga_dummy_app/);
    }
  );

  await withEnv(
    makeDummyBaseEnv({
      JWT_SECRET: ACTUAL_JWT_SECRET,
      SPARTA_DUMMY_JWT_SECRET: ACTUAL_JWT_SECRET,
    }),
    async () => {
      assert.throws(() => getJwtSecret(), /distinct from actual JWT_SECRET/);
    }
  );
});

test("B. Login dummy, bcrypt, brute-force rate limit, serta blokir Quick Login & SSO", async () => {
  await withEnv(makeDummyBaseEnv(), async () => {
    const mock = createMockDummyPool({ includeActualUsers: true });
    (globalThis as unknown as { dummyPool: unknown }).dummyPool = mock.pool;

    // 1. Login akun dummy valid
    const okReq = new Request("https://siaga.sparta-alfamart.web.id/pengujian/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "10.10.0.1" },
      body: JSON.stringify({ identifier: "dummy.bmc.sidoarjo", password: "DummyMentorTest!2026" }),
    });
    const okRes = await loginPost(okReq);
    assert.equal(okRes.status, 200);
    const okJson = await okRes.json();
    assert.equal(okJson.success, true);
    assert.equal(okJson.redirect, "/pengujian");
    assert.ok(okRes.cookies.get(DUMMY_ACCESS_TOKEN_COOKIE)?.value);
    assert.ok(okRes.cookies.get(DUMMY_REFRESH_TOKEN_COOKIE)?.value);
    assert.equal(okRes.cookies.get("siaga_session"), undefined);
    assert.equal(okRes.cookies.get("siaga_refresh"), undefined);

    // 2. Akun nonaktif ditolak 403
    const inactiveReq = new Request("https://siaga.sparta-alfamart.web.id/pengujian/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "10.10.0.2" },
      body: JSON.stringify({ identifier: "dummy.bbc.manado", password: "DummyMentorTest!2026" }),
    });
    const inactiveRes = await loginPost(inactiveReq);
    assert.equal(inactiveRes.status, 403);
    clearDummyLoginFailures("dummy.bbc.manado");

    // 3. Brute force: 5 gagal -> percobaan ke-6 kena HTTP 429 + Retry-After
    for (let i = 0; i < 5; i++) {
      const badRes = await loginPost(
        new Request("https://siaga.sparta-alfamart.web.id/pengujian/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-forwarded-for": "10.10.0.3" },
          body: JSON.stringify({ identifier: "dummy.bms.sidoarjo", password: "WrongPassword!" }),
        })
      );
      assert.equal(badRes.status, 401);
    }
    const blockedRes = await loginPost(
      new Request("https://siaga.sparta-alfamart.web.id/pengujian/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "10.10.0.3" },
        body: JSON.stringify({ identifier: "dummy.bms.sidoarjo", password: "DummyMentorTest!2026" }),
      })
    );
    assert.equal(blockedRes.status, 429);
    assert.ok(Number(blockedRes.headers.get("retry-after")) > 0);

    // 4. Quick Login & SSO ditolak pada dummy
    const quickRes = await quickLoginPost(
      new Request("https://siaga.sparta-alfamart.web.id/pengujian/api/auth/quick-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: "sysadmin" }),
      })
    );
    assert.equal(quickRes.status, 403);

    const ssoRes = await ssoCallbackGet(
      new Request("https://siaga.sparta-alfamart.web.id/pengujian/auth/sso/callback?token=abc")
    );
    assert.equal(ssoRes.status, 307);
    assert.ok(ssoRes.headers.get("location")?.includes("/pengujian/login?error=DummyModeSsoDisabled"));
  });
});

test("C. Isolasi silang login, token JWT/refresh, cookie, dan logout independen Actual <-> Dummy", async () => {
  // 1. Token & akun actual ditolak di dummy
  let actualAccessToken = "";
  let actualRefreshToken = "";
  await withEnv(
    {
      NODE_ENV: "production",
      APP_ENV: undefined,
      SPARTA_ENVIRONMENT: undefined,
      SPARTA_DUMMY_MODE: undefined,
      SPARTA_DEV_DATA_MODE: undefined,
      DATABASE_URL: ACTUAL_DB_URL,
      JWT_SECRET: ACTUAL_JWT_SECRET,
      PRIVATE_STORAGE_ROOT: "/var/lib/sparta-siaga/storage",
      SPARTA_INTERNAL_WORKER_SECRET: "actual-worker-secret-min-32-characters-ok",
      NEXT_PUBLIC_APP_BASE_PATH: undefined,
      SPARTA_APP_BASE_PATH: undefined,
      NEXT_PUBLIC_SPARTA_ENVIRONMENT: undefined,
    },
    async () => {
      assert.equal(getSpartaEnvironment(), "production");
      assert.equal(getAccessTokenCookieName(), "siaga_session");
      assert.equal(getRefreshTokenCookieName(), "siaga_refresh");
      actualAccessToken = await signSession({ id: "usr_actual_emp_01", nik: "2024001", systemRole: "USER", v: 1 });
      actualRefreshToken = generateRefreshToken();
      assert.ok(actualRefreshToken.startsWith("production."));

      // Akun dummy ditolak di Production aktual (meski local transition aktif)
      const mockActualPool = createMockDummyPool({ includeActualUsers: true }).pool;
      (globalThis as unknown as { isolatedPool: unknown }).isolatedPool = mockActualPool;
      process.env.SPARTA_LOCAL_LOGIN_TRANSITION_ENABLED = "true";
      const dummyOnActualRes = await loginPost(
        new Request("https://siaga.sparta-alfamart.web.id/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ identifier: "dummy.bmc.sidoarjo", password: "DummyMentorTest!2026" }),
        })
      );
      assert.equal(dummyOnActualRes.status, 403);
      assert.equal((await dummyOnActualRes.json()).code, "DUMMY_ACCOUNT_FORBIDDEN_IN_PRODUCTION");
    }
  );

  // 2. Uji di sisi Dummy
  let dummyAccessToken = "";
  let dummyRefreshToken = "";
  await withEnv(makeDummyBaseEnv(), async () => {
    const mock = createMockDummyPool({ includeActualUsers: true });
    (globalThis as unknown as { dummyPool: unknown }).dummyPool = mock.pool;

    // Akun actual & System Admin ditolak di dummy
    assert.equal(
      isDummyAccountIdentity({
        id: "usr_actual_emp_01",
        nik: "2024001",
        email: "karyawan@alfamart.co.id",
        systemRole: "USER",
        businessRole: "bmc",
        scope: "BRANCH",
        branch: "BANDUNG",
        source: "LOCAL",
      }),
      false
    );
    const actualLoginOnDummy = await loginPost(
      new Request("https://siaga.sparta-alfamart.web.id/pengujian/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: "usr_actual_emp_01", password: "DummyMentorTest!2026" }),
      })
    );
    assert.equal(actualLoginOnDummy.status, 401);

    const sysadminLoginOnDummy = await loginPost(
      new Request("https://siaga.sparta-alfamart.web.id/pengujian/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: "siaga@admin.com", password: "DummyMentorTest!2026" }),
      })
    );
    assert.equal(sysadminLoginOnDummy.status, 401);

    // Token actual tidak berlaku pada dummy
    assert.equal(await verifySession(actualAccessToken), null);
    assert.equal(hasCurrentRefreshEnvironment(actualRefreshToken), false);
    assert.equal(await rotateDeviceSession(actualRefreshToken), null);
    assert.equal(
      await getSessionUser(
        new Request("https://siaga.sparta-alfamart.web.id/pengujian/api/auth/me", {
          headers: { cookie: `siaga_session=${actualAccessToken}; siaga_refresh=${actualRefreshToken}` },
        })
      ),
      null
    );

    // Login dummy valid & cek cookie path + logout independen
    const loginRes = await loginPost(
      new Request("https://siaga.sparta-alfamart.web.id/pengujian/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: "dummy.bmc.sidoarjo", password: "DummyMentorTest!2026" }),
      })
    );
    assert.equal(loginRes.status, 200);
    dummyAccessToken = loginRes.cookies.get(DUMMY_ACCESS_TOKEN_COOKIE)!.value;
    dummyRefreshToken = loginRes.cookies.get(DUMMY_REFRESH_TOKEN_COOKIE)!.value;
    assert.ok(dummyRefreshToken.startsWith("dummy."));
    assert.equal(getSessionCookieOptions().path, "/pengujian");

    // Logout dummy tidak menghapus cookie actual (hanya maxAge=0 pada siaga_dummy_*)
    const logoutRes = await logoutPost(
      new Request("https://siaga.sparta-alfamart.web.id/pengujian/api/auth/logout", {
        method: "POST",
        headers: {
          cookie: `siaga_session=${actualAccessToken}; siaga_refresh=${actualRefreshToken}; ${DUMMY_ACCESS_TOKEN_COOKIE}=${dummyAccessToken}; ${DUMMY_REFRESH_TOKEN_COOKIE}=${dummyRefreshToken}`,
        },
      })
    );
    assert.equal(logoutRes.status, 200);
    const logoutBody = await logoutRes.json();
    assert.equal(logoutBody.redirectTo, "/pengujian/login");
    assert.equal(logoutRes.cookies.get(DUMMY_ACCESS_TOKEN_COOKIE)?.value, "");
    assert.equal(logoutRes.cookies.get(DUMMY_REFRESH_TOKEN_COOKIE)?.value, "");
    assert.equal(logoutRes.cookies.get("siaga_session"), undefined);
    assert.equal(logoutRes.cookies.get("siaga_refresh"), undefined);

    // Session dummy sudah dicabut di DB
    const storedSess = Array.from(mock.sessions.values()).find(
      (s) => s.refresh_token_hash === hashToken(dummyRefreshToken)
    );
    assert.equal(storedSess?.is_revoked, true);
  });

  // 3. Token dummy ditolak pada Production actual
  await withEnv(
    {
      NODE_ENV: "production",
      APP_ENV: undefined,
      SPARTA_ENVIRONMENT: undefined,
      SPARTA_DUMMY_MODE: undefined,
      DATABASE_URL: ACTUAL_DB_URL,
      JWT_SECRET: ACTUAL_JWT_SECRET,
      PRIVATE_STORAGE_ROOT: "/var/lib/sparta-siaga/storage",
      SPARTA_INTERNAL_WORKER_SECRET: "actual-worker-secret-min-32-characters-ok",
    },
    async () => {
      assert.equal(await verifySession(dummyAccessToken), null);
      assert.equal(hasCurrentRefreshEnvironment(dummyRefreshToken), false);
    }
  );
});

test("D. Otorisasi role & cabang dummy, HO Admin bukan System Admin, dan kompatibilitas 38 tabel tanpa DDL runtime", async () => {
  await withEnv(makeDummyBaseEnv(), async () => {
    const mock = createMockDummyPool();
    (globalThis as unknown as { dummyPool: unknown }).dummyPool = mock.pool;

    // 1. BMC Sidoarjo hanya boleh akses laporan SIDOARJO, bukan MANADO
    const bmcUser = await dbGetUserByIdentifier("dummy.bmc.sidoarjo");
    assert.ok(bmcUser);
    assert.equal(canUseSessionIdentity(bmcUser), true);
    const bmcJwt = await signSession({ id: bmcUser.id, nik: bmcUser.nik, systemRole: bmcUser.systemRole, v: 1 });
    const bmcCtx = await getSessionUser(
      new Request("https://siaga.sparta-alfamart.web.id/pengujian/api/reports", {
        headers: { cookie: `${DUMMY_ACCESS_TOKEN_COOKIE}=${bmcJwt}` },
      })
    );
    assert.ok(bmcCtx);
    assert.equal(bmcCtx.systemRole, "USER");
    assert.equal(bmcCtx.role, "bmc");
    assert.equal(bmcCtx.branch, "SIDOARJO");
    assert.equal(hasAdminCapability(bmcCtx, "MANAGE_USERS"), false);

    const sidoarjoPrelimInc = { id: "INC-1", branch: "SIDOARJO", status: "pending_verification" } as unknown as IncidentRecord;
    const manadoPrelimInc = { id: "INC-2", branch: "MANADO", status: "pending_verification" } as unknown as IncidentRecord;
    const sidoarjoConfirmedInc = {
      id: "INC-3",
      branch: "SIDOARJO",
      status: "confirmed_affected",
      verification: { bmApproval: { decision: "approved" } },
    } as unknown as IncidentRecord;
    const manadoConfirmedInc = {
      id: "INC-4",
      branch: "MANADO",
      status: "confirmed_affected",
      verification: { bmApproval: { decision: "approved" } },
    } as unknown as IncidentRecord;

    assert.equal(canViewReport(bmcCtx, sidoarjoPrelimInc), true);
    assert.equal(canViewReport(bmcCtx, manadoPrelimInc), false);

    // 2. HO Admin dummy bukan System Admin, view seluruh cabang terkonfirmasi, tidak boleh melihat laporan preliminary/action operasional
    const hoUser = await dbGetUserById("usr_dummy_ho_admin");
    assert.ok(hoUser);
    const hoJwt = await signSession({ id: hoUser.id, nik: hoUser.nik, systemRole: hoUser.systemRole, v: 1 });
    const hoCtx = await getSessionUser(
      new Request("https://siaga.sparta-alfamart.web.id/pengujian/api/reports", {
        headers: { cookie: `${DUMMY_ACCESS_TOKEN_COOKIE}=${hoJwt}` },
      })
    );
    assert.ok(hoCtx);
    assert.equal(hoCtx.systemRole, "USER");
    assert.equal(hoCtx.scope, "HO");
    assert.equal(hoCtx.branch, null);
    assert.equal(hasAdminCapability(hoCtx, "MANAGE_USERS"), false);
    assert.equal(canViewReport(hoCtx, sidoarjoPrelimInc), false);
    assert.equal(canViewReport(hoCtx, sidoarjoConfirmedInc), true);
    assert.equal(canViewReport(hoCtx, manadoConfirmedInc), true);
    assert.equal(canActOnReport(hoCtx, sidoarjoConfirmedInc), false);

    // 3. Helper ensure*Table tidak menjalankan CREATE/ALTER DDL saat mode dummy (kompatibel role siaga_dummy_app)
    const beforeLogLen = mock.sqlLog.length;
    await ensureUserSessionsTable();
    await ensureCompletionApprovalTables();
    await ensureEstimationRoutesTable();
    await dbInitEstimationsTable();
    await ensureMilestoneTables();
    await ensureProgressTables();
    await ensureLifecycleSchema();
    const ddlExecuted = mock.sqlLog
      .slice(beforeLogLen)
      .some((q) => /\b(CREATE\s+TABLE|ALTER\s+TABLE)\b/i.test(q));
    assert.equal(ddlExecuted, false);
  });
});

test("E. Pencegahan seluruh efek samping eksternal di sisi server dan kompatibilitas proxy /pengujian + SW", async () => {
  await withEnv(
    makeDummyBaseEnv({
      SMTP_HOST: "smtp.example.com",
      EMAIL_NOTIFICATIONS_ENABLED: "true",
      MAINTENANCE_AHO_DATABASE_URL: "postgresql://reader:pass@localhost:5432/maintenance",
      NEXT_PUBLIC_BMS_SYSTEM_URL: "https://maint.example.com",
      NEXT_PUBLIC_BES_SYSTEM_URL: "https://eng.example.com",
      SPARTA_BRANCH_MASTER_ENABLED: "true",
      STORE_MASTER_SOURCE: "portal",
      PRIVATE_STORAGE_ROOT: "/var/lib/sparta-siaga/actual-storage",
    }),
    async () => {
      const mock = createMockDummyPool({ includeStores: false });
      (globalThis as unknown as { dummyPool: unknown }).dummyPool = mock.pool;

      // 1. Email & Distribution (Email + WhatsApp)
      assert.equal(getEmailTransporter(), null);
      const em1 = await sendEmergencyEmail({ to: "dc.sidoarjo@alfamart.co.id", subject: "x", html: "<p>x</p>", branch: "SIDOARJO" });
      assert.equal(em1.status, "suppressed_testing_mode");
      const em2 = await sendHoApprovalNotificationEmail({ to: "ho@alfamart.co.id", subject: "x", html: "<p>x</p>", reportId: "INC-1", branch: "SIDOARJO" });
      assert.equal(em2.status, "suppressed_testing_mode");
      const em3 = await sendAdminTestEmail("novalalfian90@gmail.com", { id: "u1", name: "u1" });
      assert.equal(em3.status, "suppressed_testing_mode");
      assert.equal((await adminEmailPost(new Request("https://siaga/pengujian/api/admin/email", { method: "POST" }))).status, 403);
      assert.equal((await adminEmailGet()).status, 403); // non-admin or blocked admin without prod pool

      const beforeDistLen = mock.sqlLog.length;
      await ReportDistributionService.distributeReport("INC-1", "SIDOARJO");
      const distQueries = mock.sqlLog.slice(beforeDistLen);
      assert.equal(distQueries.some((q) => /CREATE TABLE/i.test(q)), false);
      assert.ok(distQueries.some((q) => /INSERT INTO report_distributions/i.test(q)));

      // 2. Web Push
      const p1 = await sendSinglePushNotification(
        { id: "s1", user_id: "u1", endpoint: "https://push.example/1", p256dh: "k", auth: "a" },
        { title: "t", body: "b" }
      );
      assert.equal(p1.success, false);
      const pSummary = await dispatchEarthquakePushNotifications({ title: "t", body: "b", branch: "SIDOARJO", eventId: "eq1" });
      assert.equal(pSummary.attempted, 0);
      assert.equal((await pushSubscribeGet()).status, 403);
      assert.equal((await pushSubscribePost(new Request("https://siaga/pengujian/api/notifications/push/subscribe", { method: "POST" }))).status, 403);
      assert.equal((await pushSubscribeDelete(new Request("https://siaga/pengujian/api/notifications/push/subscribe", { method: "DELETE" }))).status, 403);
      assert.equal((await pushTestPost(new Request("https://siaga/pengujian/api/notifications/push/test", { method: "POST" }))).status, 403);

      // 3. Master Toko Sync & Loader (tanpa fallback ke data/stores-master.csv 21.550 toko)
      assert.throws(() => syncMasterStores(), { code: "DUMMY_EXTERNAL_SIDE_EFFECT_BLOCKED" });
      assert.equal((await storeSyncPost(new Request("https://siaga/pengujian/api/stores/sync", { method: "POST" }))).status, 403);
      const loadedStores = await getOrLoadMasterStores(true);
      assert.equal(loadedStores.length, 0);

      // 4. Portal SPARTA & Feature Rollout
      assert.equal(branchMasterEnabled(), false);
      assert.equal(portalStoresEnabled(), false);
      assert.equal((await spartaProvisionPost(new Request("https://siaga/pengujian/internal/sparta/provision", { method: "POST" }))).status, 403);
      assert.equal((await userSyncGet(new Request("https://siaga/pengujian/api/admin/users/sync"))).status, 403);
      assert.equal((await userSyncPost(new Request("https://siaga/pengujian/api/admin/users/sync", { method: "POST" }))).status, 403);

      // 5. Maintenance / Engineering AHO & Integration API
      assert.throws(() => getMaintenanceDbPool(), /FATAL_DUMMY_ISOLATION_VIOLATION/);
      assert.equal(getExternalSystemConfig("toko").isConfigured, false);
      assert.equal(getExternalSystemConfig("dc").url, null);
      const intAuth = await authenticateIntegrationRequest(new Request("https://siaga/pengujian/api/integrations/v1/approved-incidents"));
      assert.equal(intAuth.success, false);
      if (!intAuth.success) {
        assert.equal(intAuth.status, 403);
      }
      assert.equal((await ahoGet(new Request("https://siaga/pengujian/api/aho"))).status, 403);
      assert.equal((await ahoStoreGet(new Request("https://siaga/pengujian/api/aho/stores/DMY001"), { params: Promise.resolve({ storeCode: "DMY001" }) })).status, 403);

      // 6. Storage foto & testing mode
      const dummyStorage = getPrivateStoragePaths();
      assert.equal(dummyStorage.root, path.resolve("/var/lib/sparta-siaga-dummy/storage"));
      assert.equal(await getProgressPhotoFile("legacy_photo.jpg"), null);
      assert.equal((await avatarPost(new Request("https://siaga/pengujian/api/profile/avatar", { method: "POST" }))).status, 403);
      assert.deepEqual(await getTestingModeState(), { enabled: false });
      await assert.rejects(() => setTestingModeState(true, { id: "u", name: "n" }), /DUMMY_MODE_TESTING_TOGGLE_FORBIDDEN/);

      const prevDummyRoot = process.env.SPARTA_DUMMY_PRIVATE_STORAGE_ROOT;
      process.env.SPARTA_DUMMY_PRIVATE_STORAGE_ROOT = "/var/lib/sparta-siaga/actual-storage/nested";
      assert.throws(() => getPrivateStoragePaths(), { code: "DUMMY_STORAGE_ISOLATION_VIOLATION" });
      process.env.SPARTA_DUMMY_PRIVATE_STORAGE_ROOT = prevDummyRoot;

      // 7. Workers & daemon otomatis
      await runAutonomousDisasterCycle();
      const syncCycleRes = await runAutonomousStoreSyncCycle(true);
      assert.equal(syncCycleRes.status, "DUMMY_WORKER_DISABLED");
      const procEqRes = await processEarthquakeAlertsAndReports([], [], true, false, false);
      assert.deepEqual(procEqRes, { dispatchedAlerts: 0, createdReports: 0 });
      assert.equal((await workerGet(new Request("https://siaga/pengujian/api/notifications/worker"))).status, 403);
      assert.equal((await workerPost(new Request("https://siaga/pengujian/api/notifications/worker", { method: "POST" }))).status, 403);
      assert.equal((await expirationPost(new Request("https://siaga/pengujian/api/incidents/expiration", { method: "POST" }))).status, 403);
      assert.equal((await outboxPost(new Request("https://siaga/pengujian/api/notifications/approval-outbox", { method: "POST" }))).status, 403);

      // 8. env-status + proxy + basePath + SW isolasi
      const envStatusRes = await envStatusGet(new Request("https://siaga.sparta-alfamart.web.id/pengujian/api/auth/env-status"));
      const envStatusJson = await envStatusRes.json();
      assert.equal(envStatusJson.isDummyMode, true);
      assert.equal(envStatusJson.appBasePath, "/pengujian");
      assert.equal(envStatusJson.isQuickLoginAllowed, false);

      assert.equal(normalizeAppBasePath("/pengujian/"), "/pengujian");
      assert.equal(withAppBasePath("/api/auth/login", "/pengujian"), "/pengujian/api/auth/login");
      assert.equal(withAppBasePath("/pengujian/api/auth/login", "/pengujian"), "/pengujian/api/auth/login");
      assert.equal(getAppBasePath(), "/pengujian");

      const blockedProxyRes = await proxy(new NextRequest("https://siaga.sparta-alfamart.web.id/pengujian/api/stores/sync", { method: "POST" }));
      assert.equal(blockedProxyRes.status, 403);

      const unauthProxyRes = await proxy(new NextRequest("https://siaga.sparta-alfamart.web.id/pengujian/reports", { method: "GET" }));
      assert.equal(unauthProxyRes.status, 307);
      assert.ok(unauthProxyRes.headers.get("location")?.endsWith("/login"));

      const swJs = fs.readFileSync(path.join(process.cwd(), "public", "sw.js"), "utf8");
      assert.ok(swJs.includes('const EXCLUDED_SUBPATHS = ["/pengujian"]'));
      assert.ok(swJs.includes("isExcludedSubpath(url.pathname) || isExcludedReferrer(request.referrer)"));
      assert.ok(swJs.includes("isExcludedSubpath(clientPath)"));
    }
  );
});
