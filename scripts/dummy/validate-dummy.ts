import path from "node:path";
import { fileURLToPath } from "node:url";
import { Pool } from "pg";
import {
  ALLOWED_DUMMY_DATABASE_NAME,
  DUMMY_APP_ENV_VAR,
  DUMMY_MIGRATOR_ENV_VAR,
  DummyQueryable,
  DummyRoleKind,
  ISOLATED_DEV_DATABASE_NAME,
  assertDummyDatabaseConnection,
  buildDummyPoolConfig,
  loadDummyEnvFileOnly,
  parseDummyCommonFlags,
  validateDummyDatabaseUrl,
} from "../../lib/dummy/dummy-db-guard";
import {
  DUMMY_ACTIVE_BUSINESS_ROLES,
  DUMMY_BRANCH_ORDER,
  DUMMY_BRANCH_ROLES,
  DummyMasterFixture,
  EXPECTED_DUMMY_BRANCH_COUNTS,
  checkStoreCodeCollisionsWithLocalMaster,
  loadDummyMasterFixture,
} from "../../lib/dummy/dummy-master-fixture";
import { isDummyAccountIdentity } from "../../lib/dummy/dummy-auth";
import {
  canActOnReport,
  canCreateManagementInstruction,
  canViewReport,
} from "../../lib/report-permissions";
import { hasAdminCapability } from "../../lib/permission-service";
import { ROLE_PERMISSION_CATALOG } from "../../types/permission";
import type { IncidentRecord } from "../../types/incident";

export interface OfflineValidationReport {
  branchesCount: number;
  storesCount: number;
  accountsCount: number;
  rolePermissionsCount: number;
  storeCollisionsCount: number;
  checks: string[];
}

export interface OnlineValidationReport extends OfflineValidationReport {
  databaseName: string;
  dbUser: string;
  appliedMigrationsCount: number;
}

const BCRYPT_HASH_REGEX = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;

export function validateDummyFixtureOffline(
  fixture: DummyMasterFixture
): OfflineValidationReport {
  const checks: string[] = [];

  if (fixture.branches.length !== 8) {
    throw new Error(`Jumlah cabang dummy harus 8, ditemukan ${fixture.branches.length}.`);
  }
  for (const expectedBranch of DUMMY_BRANCH_ORDER) {
    if (!fixture.branches.some((b) => b.code === expectedBranch)) {
      throw new Error(`Cabang '${expectedBranch}' tidak ditemukan pada fixture.`);
    }
  }
  checks.push("8 cabang kanonik tervalidasi");

  if (fixture.stores.length !== 30) {
    throw new Error(`Jumlah toko dummy harus 30, ditemukan ${fixture.stores.length}.`);
  }
  const collisions = checkStoreCodeCollisionsWithLocalMaster(fixture.stores);
  if (collisions.length > 0) {
    throw new Error(
      `Kode toko dummy bertabrakan dengan master lokal: ${collisions.join(", ")}.`
    );
  }
  for (const branchCode of DUMMY_BRANCH_ORDER) {
    const count = fixture.stores.filter((s) => s.cabang === branchCode).length;
    if (count !== EXPECTED_DUMMY_BRANCH_COUNTS[branchCode]) {
      throw new Error(
        `Jumlah toko cabang '${branchCode}' (${count}) tidak sesuai (${EXPECTED_DUMMY_BRANCH_COUNTS[branchCode]}).`
      );
    }
  }
  checks.push("30 toko DMY001-DMY030 bebas tabrakan & komposisi per cabang valid");

  if (fixture.accounts.length !== 57) {
    throw new Error(`Jumlah akun dummy harus 57, ditemukan ${fixture.accounts.length}.`);
  }

  const ids = new Set<string>();
  const niks = new Set<string>();
  const emails = new Set<string>();

  for (const acc of fixture.accounts) {
    if (ids.has(acc.id)) throw new Error(`Duplikasi id akun: ${acc.id}`);
    if (niks.has(acc.nik)) throw new Error(`Duplikasi nik akun: ${acc.nik}`);
    if (emails.has(acc.email)) throw new Error(`Duplikasi email akun: ${acc.email}`);
    ids.add(acc.id);
    niks.add(acc.nik);
    emails.add(acc.email);

    if (acc.systemRole === "ADMIN") {
      throw new Error(`Akun '${acc.username}' tidak boleh berstatus System Admin.`);
    }
    if (!isDummyAccountIdentity(acc)) {
      throw new Error(`Akun '${acc.username}' terblokir oleh aturan session identity dummy.`);
    }
  }

  for (const branchCode of DUMMY_BRANCH_ORDER) {
    const branchAccounts = fixture.accounts.filter((a) => a.branch === branchCode);
    if (branchAccounts.length !== 7) {
      throw new Error(`Cabang '${branchCode}' harus punya 7 akun, ditemukan ${branchAccounts.length}.`);
    }
    for (const roleDef of DUMMY_BRANCH_ROLES) {
      if (!branchAccounts.some((a) => a.businessRole === roleDef.key)) {
        throw new Error(`Role '${roleDef.key}' hilang di cabang '${branchCode}'.`);
      }
    }
  }

  const hoAdmins = fixture.accounts.filter((a) => a.scope === "HO");
  if (hoAdmins.length !== 1) {
    throw new Error(`Harus ada tepat 1 akun HO Admin, ditemukan ${hoAdmins.length}.`);
  }
  const ho = hoAdmins[0];
  const hoCtx = {
    id: ho.id,
    name: ho.name,
    nik: ho.nik,
    email: ho.email,
    role: ho.businessRole,
    systemRole: ho.systemRole,
    scope: ho.scope,
    branch: ho.branch,
    branchCode: ho.branchCode,
  };
  if (hasAdminCapability(hoCtx, "MANAGE_USERS")) {
    throw new Error("Akun HO Admin tidak boleh memiliki kapabilitas System Admin.");
  }
  if (canCreateManagementInstruction(hoCtx)) {
    throw new Error("Akun HO Admin tidak boleh membuat Management Instruction (khusus GM/SM HO).");
  }
  const sampleReport = {
    id: "INC-CHECK",
    date: "2026-11-27",
    disasterType: "earthquake",
    reportOrigin: "automatic_earthquake",
    storeId: "SAT-DMY001",
    storeName: "DUMMY REO",
    branch: "SIDOARJO",
    branchCode: "SIDOARJO",
    locationCity: "SIDOARJO",
    status: "pending_confirmation",
    progress: 0,
    timeline: [],
    createdAt: "2026-11-27T00:00:00.000Z",
    updatedAt: "2026-11-27T00:00:00.000Z",
  } as IncidentRecord;
  if (!canViewReport(hoCtx, sampleReport) || canActOnReport(hoCtx, sampleReport)) {
    throw new Error("Akun HO Admin harus bersifat read-only lintas cabang.");
  }
  checks.push("57 akun (8x7 cabang + 1 HO Admin non-System-Admin) & aturan akses valid");

  for (const role of DUMMY_ACTIVE_BUSINESS_ROLES) {
    const catalog = ROLE_PERMISSION_CATALOG[role] || [];
    const roleEntries = fixture.rolePermissions.filter((p) => p.businessRole === role);
    if (roleEntries.length !== catalog.length) {
      throw new Error(
        `Role '${role}' memiliki ${roleEntries.length} permission, diharapkan ${catalog.length}.`
      );
    }
  }
  checks.push("Matriks role_permissions untuk 8 role aktif cocok dengan katalog");

  return {
    branchesCount: fixture.branches.length,
    storesCount: fixture.stores.length,
    accountsCount: fixture.accounts.length,
    rolePermissionsCount: fixture.rolePermissions.length,
    storeCollisionsCount: collisions.length,
    checks,
  };
}

export async function validateDummyDatabaseOnline(
  client: DummyQueryable,
  fixture: DummyMasterFixture,
  options: { expectedDatabaseName: string; roleKind?: DummyRoleKind; allowIsolatedDev?: boolean }
): Promise<OnlineValidationReport> {
  const offline = validateDummyFixtureOffline(fixture);
  const conn = await assertDummyDatabaseConnection(client, {
    expectedDatabaseName: options.expectedDatabaseName,
    roleKind: options.roleKind,
    allowIsolatedDev: options.allowIsolatedDev,
    requireNonSuperuser: true,
  });

  const { rows: migRows } = await client.query(
    "SELECT name FROM sparta_schema_migrations ORDER BY name ASC"
  );
  const appliedSet = new Set(migRows.map((r) => String(r.name)));
  for (let i = 1; i <= 17; i++) {
    const prefix = `${String(i).padStart(3, "0")}_`;
    if (![...appliedSet].some((name) => name.startsWith(prefix))) {
      throw new Error(`Migration dengan prefix '${prefix}' belum diterapkan di '${conn.databaseName}'.`);
    }
  }

  const { rows: storeRows } = await client.query(
    "SELECT id, kode_toko, nama_toko, cabang, latitude, longitude FROM stores ORDER BY kode_toko ASC"
  );
  if (storeRows.length !== 30) {
    throw new Error(`Tabel stores harus berisi 30 baris, ditemukan ${storeRows.length}.`);
  }
  const storeByCode = new Map(storeRows.map((r) => [String(r.kode_toko), r]));
  for (const expected of fixture.stores) {
    const actual = storeByCode.get(expected.kodeToko);
    if (!actual) {
      throw new Error(`Toko '${expected.kodeToko}' hilang di database.`);
    }
    if (
      String(actual.cabang) !== expected.cabang ||
      String(actual.nama_toko) !== expected.namaToko ||
      Math.abs(Number(actual.latitude) - expected.latitude) > 1e-6 ||
      Math.abs(Number(actual.longitude) - expected.longitude) > 1e-6
    ) {
      throw new Error(`Data toko '${expected.kodeToko}' di DB tidak sesuai fixture.`);
    }
  }

  const { rows: userRows } = await client.query(
    `SELECT id, external_user_id, nik, email, system_role, business_role, scope, branch, status, source, password_hash
     FROM users ORDER BY id ASC`
  );
  if (userRows.length !== 57) {
    throw new Error(`Tabel users harus berisi 57 baris, ditemukan ${userRows.length}.`);
  }
  const userById = new Map(userRows.map((r) => [String(r.id), r]));
  const distinctHashes = new Set<string>();

  for (const expected of fixture.accounts) {
    const actual = userById.get(expected.id);
    if (!actual) {
      throw new Error(`Akun '${expected.id}' hilang di database.`);
    }
    if (actual.external_user_id !== null && actual.external_user_id !== undefined) {
      throw new Error(`Akun dummy '${expected.id}' tidak boleh memiliki external_user_id.`);
    }
    if (
      String(actual.nik) !== expected.nik ||
      String(actual.email) !== expected.email ||
      String(actual.system_role) !== "USER" ||
      String(actual.business_role) !== expected.businessRole ||
      String(actual.scope) !== expected.scope ||
      (actual.branch ?? null) !== expected.branch ||
      String(actual.status) !== "ACTIVE" ||
      String(actual.source) !== "LOCAL"
    ) {
      throw new Error(`Atribut akun '${expected.id}' di DB tidak sesuai fixture.`);
    }
    const hash = String(actual.password_hash || "");
    if (!BCRYPT_HASH_REGEX.test(hash)) {
      throw new Error(`Password hash akun '${expected.id}' kosong atau bukan format bcrypt yang valid.`);
    }
    if (distinctHashes.has(hash)) {
      throw new Error(`Duplikasi password_hash terdeteksi pada '${expected.id}'.`);
    }
    distinctHashes.add(hash);
  }

  const { rows: permRows } = await client.query(
    "SELECT business_role, permission_key, effect FROM role_permissions"
  );
  const permMap = new Map(
    permRows.map((r) => [`${r.business_role}:${r.permission_key}`, String(r.effect)])
  );
  for (const expected of fixture.rolePermissions) {
    const key = `${expected.businessRole}:${expected.permissionKey}`;
    if (permMap.get(key) !== expected.effect) {
      throw new Error(`Role permission '${key}' tidak sesuai (diharapkan ${expected.effect}).`);
    }
  }

  return {
    ...offline,
    databaseName: conn.databaseName,
    dbUser: conn.dbUser,
    appliedMigrationsCount: migRows.length,
    checks: [
      ...offline.checks,
      `Migration 001..017 terpasang (${migRows.length} total)`,
      "30 baris stores, 57 baris users (bcrypt unik), dan role_permissions di DB cocok 100%",
    ],
  };
}

async function main() {
  const flags = parseDummyCommonFlags(process.argv.slice(2));
  let offlineOnly = false;

  for (const arg of flags.restArgs) {
    if (arg === "--offline") {
      offlineOnly = true;
    } else {
      throw new Error(`Opsi tidak dikenal: '${arg}'.`);
    }
  }

  if (flags.help) {
    console.log(`
SPARTA SIAGA — Dummy Ecosystem Validator

Usage:
  tsx scripts/dummy/validate-dummy.ts [--offline] [--allow-isolated-dev]
`);
    return;
  }

  const fixture = loadDummyMasterFixture();
  if (offlineOnly) {
    const report = validateDummyFixtureOffline(fixture);
    console.log(JSON.stringify({ mode: "offline", ...report }, null, 2));
    return;
  }

  const { referenceProdDatabaseUrl } = loadDummyEnvFileOnly();
  const rawUrl =
    process.env[DUMMY_APP_ENV_VAR]?.trim() ||
    process.env[DUMMY_MIGRATOR_ENV_VAR]?.trim();
  const envVarName = process.env[DUMMY_APP_ENV_VAR]?.trim()
    ? DUMMY_APP_ENV_VAR
    : DUMMY_MIGRATOR_ENV_VAR;
  const roleKind: DummyRoleKind =
    envVarName === DUMMY_APP_ENV_VAR ? "app" : "migrator";

  const validated = validateDummyDatabaseUrl(rawUrl, {
    purpose: "validate",
    roleKind,
    allowIsolatedDev: flags.allowIsolatedDev,
    confirmTarget: flags.confirmTarget,
    referenceProdDatabaseUrl,
    envVarName,
  });

  const expectedDatabaseName =
    flags.allowIsolatedDev && validated.databaseName === ISOLATED_DEV_DATABASE_NAME
      ? ISOLATED_DEV_DATABASE_NAME
      : ALLOWED_DUMMY_DATABASE_NAME;

  const pool = new Pool(buildDummyPoolConfig(validated.url));
  const client = await pool.connect();
  try {
    const report = await validateDummyDatabaseOnline(client, fixture, {
      expectedDatabaseName,
      roleKind,
      allowIsolatedDev: flags.allowIsolatedDev,
    });
    console.log(JSON.stringify({ mode: "online", ...report }, null, 2));
  } finally {
    client.release();
    await pool.end();
  }
}

const isMainModule =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMainModule) {
  main().catch((error) => {
    console.error("[DummyValidate] Gagal:", error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
