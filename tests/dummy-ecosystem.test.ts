import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import bcrypt from "bcryptjs";
import {
  DUMMY_ACTIVE_BUSINESS_ROLES,
  DUMMY_BRANCH_ORDER,
  DUMMY_BRANCH_ROLES,
  EXPECTED_DUMMY_BRANCH_COUNTS,
  checkStoreCodeCollisionsWithLocalMaster,
  loadDummyMasterFixture,
} from "../lib/dummy/dummy-master-fixture";
import {
  DUMMY_APP_ROLE,
  DUMMY_MIGRATOR_ROLE,
  assertDummyDatabaseConnection,
  validateDummyDatabaseUrl,
} from "../lib/dummy/dummy-db-guard";
import { runDummyMigrations } from "../scripts/dummy/migrate-dummy";
import {
  loadExistingDummyCredentials,
  seedDummyMasterData,
  validateCredentialsExportPath,
} from "../scripts/dummy/seed-dummy";
import {
  validateDummyDatabaseOnline,
  validateDummyFixtureOffline,
} from "../scripts/dummy/validate-dummy";
import {
  PRESERVED_MASTER_TABLES,
  TRANSACTIONAL_TABLES_IN_DELETE_ORDER,
  assertNoMasterTableOverlap,
  resetDummyTransactions,
} from "../scripts/dummy/reset-dummy-transactions";
import {
  auditDummyRoleIsolation,
  classifyPostgresIsolationProbeError,
} from "../scripts/dummy/check-dummy-isolation";
import {
  DEFAULT_BUNDLE_OUTPUT_PATH,
  buildDummyMigrationBundleSql,
  selectEligibleDummyMigrations,
  validateBundleSqlOffline,
} from "../scripts/dummy/generate-migration-bundle";
import {
  DEFAULT_SEED_BUNDLE_PATH,
  buildDummySeedBundleSql,
  extractUserHashesFromSeedSql,
  generateDummyCredentialsWithHashes,
  generateOrReuseSeedBundle,
  validateSeedBundleSqlOffline,
  verifyCredentialsMatchSeedSql,
} from "../scripts/dummy/generate-seed-bundle";
import {
  DEFERRED_MIGRATIONS,
  loadMigrationFiles,
  verifyReportApprovalOutboxCompatibility,
} from "../scripts/migrate-production.mjs";
import { isTestExecutionContext } from "../lib/runtime-config";
import { CANONICAL_BRANCH_LIST } from "../lib/branch-utils";
import { isValidHumanBusinessRole } from "../lib/role-catalog";
import { canUseSessionIdentity } from "../lib/session-environment";
import { isDummyAccountIdentity } from "../lib/dummy/dummy-auth";
import { hasAdminCapability } from "../lib/permission-service";
import {
  canActOnReport,
  canCreateManagementInstruction,
  canViewReport,
} from "../lib/report-permissions";
import { ROLE_PERMISSION_CATALOG } from "../types/permission";
import type { IncidentRecord } from "../types/incident";

function createSqlMockClient(
  handler: (sql: string, params: unknown[]) => Record<string, unknown>[]
) {
  const calls: Array<{ sql: string; params: unknown[] }> = [];
  return {
    calls,
    async query(sql: string, params: unknown[] = []) {
      calls.push({ sql, params });
      return { rows: handler(sql, params) };
    },
  };
}

test("fixture master dummy memuat tepat 8 cabang kanonik, 30 toko DMY001-DMY030 bebas tabrakan, dan koordinat presisi", () => {
  const fixture = loadDummyMasterFixture();
  const canonicalCodes = new Set(CANONICAL_BRANCH_LIST.map((b) => b.code));

  assert.equal(fixture.branches.length, 8);
  assert.deepEqual(
    fixture.branches.map((b) => b.code),
    [...DUMMY_BRANCH_ORDER]
  );
  for (const branch of fixture.branches) {
    assert.ok(canonicalCodes.has(branch.code), `Cabang ${branch.code} harus kanonik`);
  }

  assert.equal(fixture.stores.length, 30);
  const actualCounts: Record<string, number> = {};
  for (const store of fixture.stores) {
    actualCounts[store.cabang] = (actualCounts[store.cabang] ?? 0) + 1;
  }
  assert.deepEqual(actualCounts, EXPECTED_DUMMY_BRANCH_COUNTS);

  // Spot check koordinat presisi dari input yang disetujui
  const first = fixture.stores[0];
  const last = fixture.stores[29];
  assert.equal(first.kodeToko, "DMY001");
  assert.equal(first.namaToko, "DUMMY REO");
  assert.equal(first.cabang, "SIDOARJO");
  assert.equal(first.latitude, -8.31116);
  assert.equal(first.longitude, 120.48521);

  assert.equal(last.kodeToko, "DMY030");
  assert.equal(last.namaToko, "DUMMY BANJARBARU");
  assert.equal(last.cabang, "BANJARMASIN");
  assert.equal(last.latitude, -3.44307);
  assert.equal(last.longitude, 114.7492);

  const collisions = checkStoreCodeCollisionsWithLocalMaster(fixture.stores);
  assert.deepEqual(collisions, []);
});

test("fixture master dummy memuat tepat 57 akun (8x7 cabang + 1 HO Admin non-System-Admin) dengan role & permission valid", () => {
  const fixture = loadDummyMasterFixture();
  const report = validateDummyFixtureOffline(fixture);

  assert.equal(report.branchesCount, 8);
  assert.equal(report.storesCount, 30);
  assert.equal(report.accountsCount, 57);
  assert.equal(report.storeCollisionsCount, 0);

  for (const branchCode of DUMMY_BRANCH_ORDER) {
    const branchAccs = fixture.accounts.filter((a) => a.branch === branchCode);
    assert.equal(branchAccs.length, 7);
    assert.deepEqual(
      branchAccs.map((a) => a.businessRole),
      DUMMY_BRANCH_ROLES.map((r) => r.key)
    );
  }

  const hoAdmin = fixture.accounts.find((a) => a.scope === "HO");
  assert.ok(hoAdmin);
  assert.equal(hoAdmin.id, "usr_dummy_ho_admin");
  assert.equal(hoAdmin.username, "dummy.ho.admin");
  assert.equal(hoAdmin.systemRole, "USER");
  assert.equal(hoAdmin.businessRole, "admin");
  assert.equal(hoAdmin.branch, null);

  const hoCtx = {
    id: hoAdmin.id,
    name: hoAdmin.name,
    nik: hoAdmin.nik,
    email: hoAdmin.email,
    role: hoAdmin.businessRole,
    systemRole: hoAdmin.systemRole,
    scope: hoAdmin.scope,
    branch: hoAdmin.branch,
    branchCode: hoAdmin.branchCode,
  };
  assert.equal(hasAdminCapability(hoCtx, "MANAGE_USERS"), false);
  assert.equal(canCreateManagementInstruction(hoCtx), false);

  const dummyReport = {
    id: "INC-DUMMY-1",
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
  assert.equal(canViewReport(hoCtx, dummyReport), true);
  assert.equal(canActOnReport(hoCtx, dummyReport), false);

  const prevSpartaEnv = process.env.SPARTA_ENVIRONMENT;
  try {
    for (const acc of fixture.accounts) {
      assert.equal(acc.systemRole, "USER");
      assert.ok(isValidHumanBusinessRole(acc.businessRole));
      assert.equal(isDummyAccountIdentity(acc), true);

      delete process.env.SPARTA_ENVIRONMENT;
      assert.equal(canUseSessionIdentity(acc), false);

      process.env.SPARTA_ENVIRONMENT = "dummy";
      assert.equal(canUseSessionIdentity(acc), true);
    }
  } finally {
    if (prevSpartaEnv === undefined) delete process.env.SPARTA_ENVIRONMENT;
    else process.env.SPARTA_ENVIRONMENT = prevSpartaEnv;
  }

  const expectedPermCount = DUMMY_ACTIVE_BUSINESS_ROLES.reduce(
    (sum, role) => sum + (ROLE_PERMISSION_CATALOG[role]?.length ?? 0),
    0
  );
  assert.equal(fixture.rolePermissions.length, expectedPermCount);
});

test("dummy-db-guard menolak DATABASE_URL kosong, database siaga, superuser postgres, reuse kredensial, dan remote tanpa --confirm-target", async () => {
  const prodRef = "postgresql://siaga_prod_writer:secret@103.127.99.241:5432/siaga?sslmode=require";

  assert.throws(
    () => validateDummyDatabaseUrl(undefined, { purpose: "migrate", referenceProdDatabaseUrl: prodRef }),
    /FATAL_DUMMY_DB_GUARD.*DATABASE_URL/
  );
  assert.throws(
    () =>
      validateDummyDatabaseUrl("postgresql://siaga_dummy_migrator:pass@103.127.99.241:5432/siaga", {
        purpose: "migrate",
        confirmTarget: "siaga",
        referenceProdDatabaseUrl: prodRef,
      }),
    /DILARANG/
  );
  assert.throws(
    () =>
      validateDummyDatabaseUrl("postgresql://postgres:pass@103.127.99.241:5432/siaga_dummy", {
        purpose: "migrate",
        confirmTarget: "siaga_dummy",
        referenceProdDatabaseUrl: prodRef,
      }),
    /postgres/
  );
  assert.throws(
    () =>
      validateDummyDatabaseUrl("postgresql://siaga_prod_writer:other@103.127.99.241:5432/siaga_dummy", {
        purpose: "migrate",
        confirmTarget: "siaga_dummy",
        referenceProdDatabaseUrl: prodRef,
      }),
    /tidak boleh sama/
  );
  assert.throws(
    () =>
      validateDummyDatabaseUrl("postgresql://siaga_dummy_migrator:pass@103.127.99.241:5432/siaga_dummy", {
        purpose: "seed",
        confirmTarget: null,
        referenceProdDatabaseUrl: prodRef,
      }),
    /--confirm-target=siaga_dummy/
  );

  const valid = validateDummyDatabaseUrl(
    "postgresql://siaga_dummy_migrator:pass@103.127.99.241:5432/siaga_dummy?sslmode=require",
    {
      purpose: "migrate",
      roleKind: "migrator",
      confirmTarget: "siaga_dummy",
      referenceProdDatabaseUrl: prodRef,
    }
  );
  assert.equal(valid.databaseName, "siaga_dummy");
  assert.equal(valid.username, DUMMY_MIGRATOR_ROLE);

  // Pengetatan role siaga_dummy: app tidak boleh dipakai untuk migrate, migrator tidak boleh untuk runtime app
  assert.throws(
    () =>
      validateDummyDatabaseUrl(
        "postgresql://siaga_dummy_app:pass@103.127.99.241:5432/siaga_dummy",
        {
          purpose: "migrate",
          roleKind: "migrator",
          confirmTarget: "siaga_dummy",
          referenceProdDatabaseUrl: prodRef,
        }
      ),
    /siaga_dummy_migrator/
  );
  assert.throws(
    () =>
      validateDummyDatabaseUrl(
        "postgresql://siaga_dummy_migrator:pass@103.127.99.241:5432/siaga_dummy",
        {
          purpose: "validate",
          roleKind: "app",
          confirmTarget: "siaga_dummy",
          referenceProdDatabaseUrl: prodRef,
        }
      ),
    /siaga_dummy_app/
  );
  assert.throws(
    () =>
      validateDummyDatabaseUrl(
        "postgresql://other_custom_role:pass@103.127.99.241:5432/siaga_dummy",
        {
          purpose: "validate",
          confirmTarget: "siaga_dummy",
          referenceProdDatabaseUrl: prodRef,
        }
      ),
    /tidak diizinkan mengakses 'siaga_dummy'/
  );

  // Pengujian terisolasi Aiven dev tetap kompatibel bila allowIsolatedDev=true
  const isolatedAiven = validateDummyDatabaseUrl(
    "postgresql://avnadmin:pass@pg-dev.aivencloud.com:25060/sparta_siaga_isolated?sslmode=require",
    {
      purpose: "migrate",
      roleKind: "migrator",
      allowIsolatedDev: true,
      confirmTarget: "sparta_siaga_isolated",
      referenceProdDatabaseUrl: prodRef,
    }
  );
  assert.equal(isolatedAiven.databaseName, "sparta_siaga_isolated");

  // Server-side guard check: database aktual, superuser, dan mismatch current_user pasca-koneksi
  const prodConnClient = createSqlMockClient(() => [
    { db_name: "siaga", db_user: DUMMY_MIGRATOR_ROLE, is_superuser: false },
  ]);
  await assert.rejects(
    () => assertDummyDatabaseConnection(prodConnClient, { expectedDatabaseName: "siaga_dummy" }),
    /database terlarang 'siaga'/
  );

  const superConnClient = createSqlMockClient(() => [
    { db_name: "siaga_dummy", db_user: "postgres", is_superuser: true },
  ]);
  await assert.rejects(
    () => assertDummyDatabaseConnection(superConnClient, { expectedDatabaseName: "siaga_dummy" }),
    /SUPERUSER/
  );

  const wrongRuntimeRoleClient = createSqlMockClient(() => [
    { db_name: "siaga_dummy", db_user: DUMMY_MIGRATOR_ROLE, is_superuser: false },
  ]);
  await assert.rejects(
    () =>
      assertDummyDatabaseConnection(wrongRuntimeRoleClient, {
        expectedDatabaseName: "siaga_dummy",
        roleKind: "app",
      }),
    /siaga_dummy_app/
  );

  const wrongMigratorRoleClient = createSqlMockClient(() => [
    { db_name: "siaga_dummy", db_user: DUMMY_APP_ROLE, is_superuser: false },
  ]);
  await assert.rejects(
    () =>
      assertDummyDatabaseConnection(wrongMigratorRoleClient, {
        expectedDatabaseName: "siaga_dummy",
        roleKind: "migrator",
      }),
    /siaga_dummy_migrator/
  );
});

test("migrate-dummy menerapkan migration eligible 001..017, melewati deferred, dan mendeteksi checksum drift", async () => {
  const client = createSqlMockClient((sql) => {
    if (sql.includes("FROM pg_roles")) {
      return [{ db_name: "siaga_dummy", db_user: "siaga_dummy_migrator", is_superuser: false }];
    }
    if (sql.includes("SELECT name, checksum FROM sparta_schema_migrations")) {
      return [{ name: "001_production_baseline.sql", checksum: "abc" }];
    }
    if (sql.includes("information_schema.tables") && sql.includes("report_approval_outbox")) {
      return [{ table_exists: false }];
    }
    return [];
  });

  const sampleMigrations = [
    { name: "001_production_baseline.sql", fullPath: "001", content: "SELECT 1;", checksum: "abc" },
    { name: "015_report_approval_outbox.sql", fullPath: "015", content: "CREATE TABLE t();", checksum: "def" },
    { name: "020_sparta_user_provisioning_stage.sql", fullPath: "020", content: "ALTER TABLE x;", checksum: "ghi" },
  ];

  const res = await runDummyMigrations(client, {
    expectedDatabaseName: "siaga_dummy",
    migrations: sampleMigrations,
    logger: { log() {}, warn() {} },
  });

  assert.deepEqual(res.applied, ["015_report_approval_outbox.sql"]);
  assert.deepEqual(res.skippedAlreadyApplied, ["001_production_baseline.sql"]);
  assert.deepEqual(res.skippedDeferred, ["020_sparta_user_provisioning_stage.sql"]);

  // Drift checksum wajib gagal
  const driftClient = createSqlMockClient((sql) => {
    if (sql.includes("FROM pg_roles")) {
      return [{ db_name: "siaga_dummy", db_user: "siaga_dummy_migrator", is_superuser: false }];
    }
    if (sql.includes("SELECT name, checksum FROM sparta_schema_migrations")) {
      return [{ name: "001_production_baseline.sql", checksum: "tampered" }];
    }
    return [];
  });
  await assert.rejects(
    () =>
      runDummyMigrations(driftClient, {
        expectedDatabaseName: "siaga_dummy",
        migrations: sampleMigrations,
        logger: { log() {}, warn() {} },
      }),
    /Checksum drift/
  );
});

test("seed-dummy idempotent: meng-upsert 30 toko + 57 akun dengan password unik ber-hash bcrypt serta menolak path export berbahaya", async () => {
  const fixture = loadDummyMasterFixture();
  const upsertedUsers = new Map<string, { hash: string; params: unknown[] }>();
  const upsertedStores = new Set<string>();
  const upsertedPerms = new Set<string>();

  const client = createSqlMockClient((sql, params) => {
    if (sql.includes("FROM pg_roles")) {
      return [{ db_name: "siaga_dummy", db_user: "siaga_dummy_migrator", is_superuser: false }];
    }
    if (sql.includes("has_stores_branch_code")) {
      return [{ has_stores_branch_code: false, has_users_branch_code: false, has_master_branches: false }];
    }
    if (sql.includes("INSERT INTO stores")) {
      upsertedStores.add(String(params[1]));
    }
    if (sql.includes("INSERT INTO users")) {
      const id = String(params[0]);
      const hash = String(params[params.length - 1]);
      if (!sql.includes("COALESCE(users.password_hash, EXCLUDED.password_hash)")) {
        throw new Error("Default seeding harus mempertahankan password existing lewat COALESCE");
      }
      upsertedUsers.set(id, { hash, params });
    }
    if (sql.includes("INSERT INTO role_permissions")) {
      upsertedPerms.add(String(params[0]));
    }
    return [];
  });

  const result = await seedDummyMasterData(client, fixture, {
    expectedDatabaseName: "siaga_dummy",
    bcryptRounds: 4,
  });

  assert.equal(result.storesUpserted, 30);
  assert.equal(result.usersUpserted, 57);
  assert.equal(result.passwordsGeneratedCount, 57);
  assert.equal(upsertedStores.size, 30);
  assert.equal(upsertedUsers.size, 57);
  assert.equal(upsertedPerms.size, fixture.rolePermissions.length);

  // Semua 57 password berbeda & valid terhadap bcrypt hash-nya masing-masing
  const plainSet = new Set(result.credentials.map((c) => c.password));
  assert.equal(plainSet.size, 57);
  for (const cred of result.credentials.slice(0, 5)) {
    const saved = upsertedUsers.get(cred.id);
    assert.ok(saved);
    assert.ok(await bcrypt.compare(cred.password, saved.hash));
  }

  // Export kredensial menolak path yang dilacak git
  assert.throws(
    () => validateCredentialsExportPath("docs/dummy-pass.json"),
    /FATAL_CREDENTIAL_EXPORT_GUARD/
  );
  assert.doesNotThrow(() =>
    validateCredentialsExportPath("scratch/dummy-accounts.credentials.local")
  );

  // Validate online dengan data hasil seed
  const validatorClient = createSqlMockClient((sql) => {
    if (sql.includes("FROM pg_roles")) {
      return [{ db_name: "siaga_dummy", db_user: "siaga_dummy_app", is_superuser: false }];
    }
    if (sql.includes("FROM sparta_schema_migrations")) {
      return Array.from({ length: 17 }, (_, idx) => ({
        name: `${String(idx + 1).padStart(3, "0")}_migration.sql`,
      }));
    }
    if (sql.includes("FROM stores")) {
      return fixture.stores.map((s) => ({
        id: s.id,
        kode_toko: s.kodeToko,
        nama_toko: s.namaToko,
        cabang: s.cabang,
        latitude: s.latitude,
        longitude: s.longitude,
      }));
    }
    if (sql.includes("FROM users")) {
      return fixture.accounts.map((a) => ({
        id: a.id,
        external_user_id: null,
        nik: a.nik,
        email: a.email,
        system_role: a.systemRole,
        business_role: a.businessRole,
        scope: a.scope,
        branch: a.branch,
        status: a.status,
        source: a.source,
        password_hash: upsertedUsers.get(a.id)!.hash,
      }));
    }
    if (sql.includes("FROM role_permissions")) {
      return fixture.rolePermissions.map((p) => ({
        business_role: p.businessRole,
        permission_key: p.permissionKey,
        effect: p.effect,
      }));
    }
    return [];
  });

  const onlineReport = await validateDummyDatabaseOnline(validatorClient, fixture, {
    expectedDatabaseName: "siaga_dummy",
  });
  assert.equal(onlineReport.storesCount, 30);
  assert.equal(onlineReport.accountsCount, 57);
  assert.equal(onlineReport.appliedMigrationsCount, 17);
});

test("reset-dummy-transactions menghapus hanya tabel transaksional dengan DELETE FROM, menjaga master, dan rollback bila invariant gagal", async () => {
  assertNoMasterTableOverlap();
  for (const masterTable of PRESERVED_MASTER_TABLES) {
    assert.ok(
      !(TRANSACTIONAL_TABLES_IN_DELETE_ORDER as readonly string[]).includes(masterTable)
    );
  }

  const deletedTables: string[] = [];
  const client = createSqlMockClient((sql, params) => {
    if (sql.includes("FROM pg_roles")) {
      return [{ db_name: "siaga_dummy", db_user: "siaga_dummy_migrator", is_superuser: false }];
    }
    if (sql.includes("to_regclass")) {
      return [{ exists_flag: params[0] === "public.incidents" || params[0] === "public.user_sessions" }];
    }
    if (sql.includes("DELETE FROM")) {
      deletedTables.push(sql);
      return [{ cnt: 4 }];
    }
    if (sql.includes("FROM public.stores")) return [{ cnt: 30 }];
    if (sql.includes("FROM public.users")) return [{ cnt: 57 }];
    if (sql.includes("FROM public.incidents")) return [{ cnt: 0 }];
    return [];
  });

  const resetRes = await resetDummyTransactions(client, {
    expectedDatabaseName: "siaga_dummy",
    dryRun: false,
  });
  assert.equal(resetRes.preservedCounts.stores, 30);
  assert.equal(resetRes.preservedCounts.users, 57);
  assert.equal(resetRes.preservedCounts.incidents, 0);
  assert.equal(deletedTables.length, 2);
  assert.ok(client.calls.every((c) => !/TRUNCATE/i.test(c.sql)));

  // Dry-run tidak melakukan DELETE
  const dryClient = createSqlMockClient((sql, params) => {
    if (sql.includes("FROM pg_roles")) {
      return [{ db_name: "siaga_dummy", db_user: "siaga_dummy_migrator", is_superuser: false }];
    }
    if (sql.includes("to_regclass")) {
      return [{ exists_flag: params[0] === "public.incidents" }];
    }
    if (sql.includes("FROM public.stores")) return [{ cnt: 30 }];
    if (sql.includes("FROM public.users")) return [{ cnt: 57 }];
    return [{ cnt: 3 }];
  });
  await resetDummyTransactions(dryClient, {
    expectedDatabaseName: "siaga_dummy",
    dryRun: true,
  });
  assert.ok(dryClient.calls.every((c) => !/DELETE/i.test(c.sql)));

  // Rollback bila jumlah stores berubah
  const badInvariantClient = createSqlMockClient((sql, params) => {
    if (sql.includes("FROM pg_roles")) {
      return [{ db_name: "siaga_dummy", db_user: "siaga_dummy_migrator", is_superuser: false }];
    }
    if (sql.includes("to_regclass")) return [{ exists_flag: params[0] === "public.incidents" }];
    if (sql.includes("DELETE FROM")) return [{ cnt: 1 }];
    if (sql.includes("FROM public.stores")) return [{ cnt: 29 }];
    if (sql.includes("FROM public.users")) return [{ cnt: 57 }];
    if (sql.includes("FROM public.incidents")) return [{ cnt: 0 }];
    return [];
  });
  await assert.rejects(
    () => resetDummyTransactions(badInvariantClient, { expectedDatabaseName: "siaga_dummy" }),
    /Invariant pasca-reset gagal/
  );
  assert.equal(badInvariantClient.calls.at(-1)?.sql, "ROLLBACK");
});

test("check-dummy-isolation lulus untuk role dummy terisolasi, memeriksa semua DB lain, dan menolak gangguan koneksi sebagai bukti isolasi", async () => {
  const safeClient = createSqlMockClient((sql) => {
    if (sql.includes("current_database() AS db_name")) {
      return [{ db_name: "siaga_dummy", db_user: "siaga_dummy_app", is_superuser: false }];
    }
    if (sql.includes("FROM pg_database d")) {
      return [
        { datname: "siaga", can_connect: false },
        { datname: "postgres", can_connect: false },
      ];
    }
    return [
      {
        rolsuper: false,
        rolcreatedb: false,
        rolcreaterole: false,
        rolinherit: false,
        rolreplication: false,
        rolbypassrls: false,
        has_schema_usage: true,
        has_schema_create: false,
        has_table_truncate: false,
        has_migration_ledger_write: false,
      },
    ];
  });

  const okAudit = await auditDummyRoleIsolation(safeClient, {
    roleKind: "app",
    expectedDatabaseName: "siaga_dummy",
    probeDatabaseConnect: async (dbName) => ({
      outcome: "POLICY_REJECTED",
      rejected: true,
      errorCode: "42501",
      message: `permission denied for database ${dbName}`,
    }),
  });
  assert.equal(okAudit.roleAttributesOk, true);
  assert.equal(okAudit.otherDatabasesCheckedCount, 2);
  assert.equal(okAudit.actualDbConnectPrivilege, false);
  assert.equal(okAudit.actualDbProbeRejected, true);
  assert.equal(okAudit.isolationMechanism, "database_privilege_revoked");

  // Lulus juga dengan mekanisme pg_hba.conf reject untuk siaga & seluruh DB lain (tanpa REVOKE CONNECT FROM PUBLIC)
  const pgHbaClient = createSqlMockClient((sql) => {
    if (sql.includes("current_database() AS db_name")) {
      return [{ db_name: "siaga_dummy", db_user: "siaga_dummy_app", is_superuser: false }];
    }
    if (sql.includes("FROM pg_database d")) {
      return [
        { datname: "postgres", can_connect: true },
        { datname: "siaga", can_connect: true },
        { datname: "sparta_other", can_connect: true },
      ];
    }
    return [
      {
        rolsuper: false,
        rolcreatedb: false,
        rolcreaterole: false,
        rolinherit: false,
        rolreplication: false,
        rolbypassrls: false,
        has_schema_usage: true,
        has_schema_create: false,
        has_table_truncate: false,
        has_migration_ledger_write: false,
      },
    ];
  });
  const probedDbs: string[] = [];
  const pgHbaAudit = await auditDummyRoleIsolation(pgHbaClient, {
    roleKind: "app",
    expectedDatabaseName: "siaga_dummy",
    probeDatabaseConnect: async (dbName) => {
      probedDbs.push(dbName);
      return {
        outcome: "POLICY_REJECTED",
        rejected: true,
        errorCode: "28000",
        message: `pg_hba.conf rejects connection for host 127.0.0.1, user siaga_dummy_app, database ${dbName}`,
      };
    },
  });
  assert.deepEqual(probedDbs, ["postgres", "siaga", "sparta_other"]);
  assert.equal(pgHbaAudit.isolationMechanism, "pg_hba_reject");
  assert.equal(pgHbaAudit.actualDbProbeRejected, true);
  assert.equal(pgHbaAudit.otherDatabasesCheckedCount, 3);

  // Gagal jika probe mengalami timeout / DNS / SSL / connection error (tidak boleh dianggap lulus)
  await assert.rejects(
    () =>
      auditDummyRoleIsolation(pgHbaClient, {
        roleKind: "app",
        expectedDatabaseName: "siaga_dummy",
        probeDatabaseConnect: async () => ({
          outcome: "CONNECTION_ERROR",
          rejected: false,
          errorCode: "ETIMEDOUT",
          message: "Connection terminated due to connection timeout",
        }),
      }),
    /FATAL_ISOLATION_PROBE_ERROR/
  );

  // Gagal jika probe koneksi ke salah satu DB lain berhasil
  await assert.rejects(
    () =>
      auditDummyRoleIsolation(pgHbaClient, {
        roleKind: "app",
        expectedDatabaseName: "siaga_dummy",
        probeDatabaseConnect: async (dbName) =>
          dbName === "siaga"
            ? { outcome: "CONNECTED_UNEXPECTEDLY", rejected: false }
            : { outcome: "POLICY_REJECTED", rejected: true, errorCode: "28000" },
      }),
    /BERHASIL padahal wajib DITOLAK/
  );

  // Gagal jika hak CONNECT masih aktif dan tidak ada probe koneksi
  await assert.rejects(
    () =>
      auditDummyRoleIsolation(pgHbaClient, {
        roleKind: "app",
        expectedDatabaseName: "siaga_dummy",
      }),
    /probe koneksi tidak dijalankan/
  );

  // Klasifikasi error probe: hanya 42501 / 28000 yang POLICY_REJECTED; timeout/DNS/SSL/28P01 => CONNECTION_ERROR
  for (const err of [
    { code: "ETIMEDOUT", message: "timeout" },
    { code: "ENOTFOUND", message: "getaddrinfo ENOTFOUND" },
    { code: "ECONNREFUSED", message: "connect ECONNREFUSED" },
    { code: "ERR_TLS_CERT_ALTNAME_INVALID", message: "TLS mismatch" },
    { code: "28P01", message: "password authentication failed" },
  ]) {
    const classified = classifyPostgresIsolationProbeError(err);
    assert.equal(classified.outcome, "CONNECTION_ERROR");
    assert.equal(classified.rejected, false);
  }
  for (const code of ["42501", "28000"]) {
    const classified = classifyPostgresIsolationProbeError({ code, message: "denied" });
    assert.equal(classified.outcome, "POLICY_REJECTED");
    assert.equal(classified.rejected, true);
  }
});

test("script SQL DBA database/dummy/* mematuhi prinsip hak minimum, tidak menjalankan REVOKE CONNECT FROM PUBLIC aktif, dan bebas kredensial asli", () => {
  const sqlDir = path.join(process.cwd(), "database", "dummy");
  const sql1 = fs.readFileSync(path.join(sqlDir, "01_create_roles_and_database.sql"), "utf8");
  const sql2 = fs.readFileSync(path.join(sqlDir, "02_configure_dummy_privileges.sql"), "utf8");
  const sql3 = fs.readFileSync(path.join(sqlDir, "03_harden_actual_db_isolation.sql"), "utf8");
  const sql4 = fs.readFileSync(path.join(sqlDir, "04_post_migration_grant_app_role.sql"), "utf8");

  for (const flag of ["NOSUPERUSER", "NOCREATEDB", "NOCREATEROLE", "NOINHERIT", "NOREPLICATION", "NOBYPASSRLS"]) {
    assert.ok(sql1.includes(flag), `01 harus menyertakan ${flag}`);
  }
  assert.ok(sql1.includes("<STRONG_DUMMY_MIGRATOR_PASSWORD>"));
  assert.ok(sql1.includes("<STRONG_DUMMY_APP_PASSWORD>"));
  assert.ok(sql1.includes("REVOKE ALL PRIVILEGES ON DATABASE siaga FROM siaga_dummy_migrator, siaga_dummy_app"));

  assert.ok(sql2.includes("current_database() <> 'siaga_dummy'"));
  assert.ok(sql2.includes("REVOKE CREATE ON SCHEMA public FROM siaga_dummy_app"));

  assert.ok(sql3.includes("current_database() <> 'siaga'"));
  assert.ok(sql3.includes("pg_hba.conf"));
  assert.ok(sql3.includes("pg_reload_conf()"));
  const activeSql3Lines = sql3
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("--"));
  assert.ok(
    !activeSql3Lines.some((line) => /REVOKE\s+CONNECT\s+ON\s+DATABASE\s+siaga\s+FROM\s+PUBLIC/i.test(line)),
    "03_harden_actual_db_isolation.sql dilarang mengeksekusi REVOKE CONNECT ON DATABASE siaga FROM PUBLIC secara aktif"
  );

  assert.ok(sql4.includes("current_database() <> 'siaga_dummy'"));
  assert.ok(sql4.includes("CREATE TABLE IF NOT EXISTS user_push_subscriptions"));
  assert.ok(sql4.includes("CREATE TABLE IF NOT EXISTS push_event_deliveries"));
  assert.ok(sql4.includes("CREATE TABLE IF NOT EXISTS store_sync_history"));
  assert.ok(sql4.includes("GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO siaga_dummy_app"));
  assert.ok(sql4.includes("REVOKE ALL PRIVILEGES ON TABLE public.sparta_schema_migrations FROM siaga_dummy_app"));
  assert.ok(sql4.includes("GRANT SELECT ON TABLE public.sparta_schema_migrations TO siaga_dummy_app"));
});

test("check-dummy-isolation menolak role app jika masih punya hak tulis pada sparta_schema_migrations", async () => {
  const ledgerWritableClient = createSqlMockClient((sql) => {
    if (sql.includes("current_database() AS db_name")) {
      return [{ db_name: "siaga_dummy", db_user: "siaga_dummy_app", is_superuser: false }];
    }
    if (sql.includes("FROM pg_database d")) {
      return [{ datname: "siaga", can_connect: false }];
    }
    return [
      {
        rolsuper: false,
        rolcreatedb: false,
        rolcreaterole: false,
        rolinherit: false,
        rolreplication: false,
        rolbypassrls: false,
        has_schema_usage: true,
        has_schema_create: false,
        has_table_truncate: false,
        has_migration_ledger_write: true,
      },
    ];
  });

  await assert.rejects(
    () =>
      auditDummyRoleIsolation(ledgerWritableClient, {
        roleKind: "app",
        expectedDatabaseName: "siaga_dummy",
      }),
    /sparta_schema_migrations/
  );
});

test("generate-migration-bundle menghasilkan SQL bundle offline 001..017 yang deterministik, aman, dan kompatibel DB kosong", async () => {
  const allMigrations = await loadMigrationFiles();
  const { eligible, deferred } = selectEligibleDummyMigrations(allMigrations);

  assert.equal(eligible.length, 18);
  assert.deepEqual(
    deferred.map((m) => m.name),
    [
      "018_user_sync_metadata_and_sso_status.sql",
      "020_sparta_user_provisioning_stage.sql",
      "021_sparta_master_conversion_stage.sql",
    ]
  );
  for (const m of eligible) {
    assert.equal(DEFERRED_MIGRATIONS.has(m.name), false);
  }

  const { sql } = buildDummyMigrationBundleSql(allMigrations);
  const report = validateBundleSqlOffline(sql, allMigrations);

  assert.equal(report.eligibleCount, 18);
  assert.equal(report.deferredExcludedCount, 3);

  // Pastikan bundle pada disk sinkron byte-per-byte dengan generator
  assert.ok(fs.existsSync(DEFAULT_BUNDLE_OUTPUT_PATH), "File bundle SQL wajib sudah tersedia di disk");
  const diskSql = fs.readFileSync(DEFAULT_BUNDLE_OUTPUT_PATH, "utf8");
  assert.equal(diskSql, sql);

  // Pastikan verifyReportApprovalOutboxCompatibility lolos pada DB baru yang masih kosong
  const emptyDbClient = createSqlMockClient((querySql) => {
    if (querySql.includes("information_schema.tables") && querySql.includes("report_approval_outbox")) {
      return [{ table_exists: false }];
    }
    return [];
  });
  const preflightResult = await verifyReportApprovalOutboxCompatibility(emptyDbClient);
  assert.deepEqual(preflightResult, { tableExists: false, compatible: true });
});

test("generate-seed-bundle menghasilkan SQL seeding idempotent, tervalidasi offline, tanpa password plaintext maupun TRUNCATE/DELETE", async () => {
  const fixture = loadDummyMasterFixture();
  const allMigrations = await loadMigrationFiles();
  const { eligible } = selectEligibleDummyMigrations(allMigrations);

  const { credentials, hashesByUserId } = await generateDummyCredentialsWithHashes(
    fixture,
    { bcryptRounds: 4 }
  );
  assert.equal(credentials.length, 57);
  assert.equal(new Set(credentials.map((c) => c.password)).size, 57);

  const sql = buildDummySeedBundleSql(fixture, hashesByUserId, eligible);
  const report = validateSeedBundleSqlOffline(sql, fixture, eligible);

  assert.equal(report.branchesCount, 8);
  assert.equal(report.storesCount, 30);
  assert.equal(report.accountsCount, 57);
  assert.equal(report.rolePermissionsCount, fixture.rolePermissions.length);
  assert.equal(report.distinctBcryptHashesCount, 57);
  assert.equal(report.eligibleMigrationsCheckedCount, 18);

  // Pastikan plaintext password tidak pernah ada di SQL dan setiap hash cocok dengan password-nya
  for (const cred of credentials) {
    assert.equal(sql.includes(cred.password), false);
  }
  for (const cred of credentials.slice(0, 5)) {
    const hash = hashesByUserId.get(cred.id)!;
    assert.equal(await bcrypt.compare(cred.password, hash), true);
  }

  assert.ok(sql.includes("DO $sparta_seed_hash_guard$"));
  const extractedHashes = extractUserHashesFromSeedSql(sql);
  assert.equal(extractedHashes.size, 57);
  const verified = await verifyCredentialsMatchSeedSql(credentials, sql);
  assert.equal(verified.verifiedCount, 57);

  // Pastikan file siaga_dummy_seed.sql pada disk valid offline
  assert.ok(fs.existsSync(DEFAULT_SEED_BUNDLE_PATH), "database/dummy/bundles/siaga_dummy_seed.sql wajib ada di disk");
  const diskSeedSql = fs.readFileSync(DEFAULT_SEED_BUNDLE_PATH, "utf8");
  const diskReport = validateSeedBundleSqlOffline(diskSeedSql, fixture, eligible);
  assert.equal(diskReport.storesCount, 30);
  assert.equal(diskReport.accountsCount, 57);
  assert.equal(diskReport.rolePermissionsCount, fixture.rolePermissions.length);

  // Pastikan validator menolak SQL yang dimodifikasi menjadi berbahaya atau tanpa hash guard
  assert.throws(
    () =>
      validateSeedBundleSqlOffline(
        diskSeedSql.replace("COMMIT;", "TRUNCATE TABLE stores;\nCOMMIT;"),
        fixture,
        eligible
      ),
    /TRUNCATE/i
  );
  assert.throws(
    () =>
      validateSeedBundleSqlOffline(
        diskSeedSql.replace("SET LOCAL ROLE siaga_dummy_migrator;", "-- removed"),
        fixture,
        eligible
      ),
    /SET LOCAL ROLE/
  );
  assert.throws(
    () =>
      validateSeedBundleSqlOffline(
        diskSeedSql.replace("ABORT_DUMMY_SEED_HASH_MISMATCH", "SKIP_CHECK"),
        fixture,
        eligible
      ),
    /ABORT_DUMMY_SEED_HASH_MISMATCH/
  );
});

test("generateOrReuseSeedBundle menggunakan ulang kredensial existing secara deterministik, menolak file corrupt/hilang, dan hanya merotasi saat eksplisit", async () => {
  const fixture = loadDummyMasterFixture();
  const allMigrations = await loadMigrationFiles();
  const { eligible } = selectEligibleDummyMigrations(allMigrations);
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "sparta-seed-reuse-"));

  try {
    const outPath = path.join(tempDir, "siaga_dummy_seed.sql");
    const credentialsOutPath = path.join(tempDir, "dummy.credentials.local");

    // 1. Generasi awal
    const first = await generateOrReuseSeedBundle({
      outPath,
      credentialsOutPath,
      fixture,
      eligibleMigrations: eligible,
      bcryptRounds: 4,
    });
    assert.equal(first.status, "WRITTEN");
    assert.equal(first.credentialsWritten, true);
    assert.equal(first.credentialsMatchedCount, 57);

    const firstCredRaw = fs.readFileSync(credentialsOutPath, "utf8");
    const firstSqlRaw = fs.readFileSync(outPath, "utf8");

    // 2. Regenerasi normal tidak menghasilkan password baru maupun mengubah SHA-256 SQL
    const second = await generateOrReuseSeedBundle({
      outPath,
      credentialsOutPath,
      fixture,
      eligibleMigrations: eligible,
      bcryptRounds: 4,
    });
    assert.equal(second.status, "REUSED_EXISTING");
    assert.equal(second.credentialsWritten, false);
    assert.equal(second.credentialsMatchedCount, 57);
    assert.equal(second.report.bundleSha256, first.report.bundleSha256);
    assert.equal(fs.readFileSync(credentialsOutPath, "utf8"), firstCredRaw);
    assert.equal(fs.readFileSync(outPath, "utf8"), firstSqlRaw);

    // Password plaintext mismatch terhadap SQL bundle wajib ditolak
    const loadedCreds = loadExistingDummyCredentials(credentialsOutPath, fixture);
    assert.equal(loadedCreds.length, 57);
    const tamperedCreds = loadedCreds.map((c, idx) =>
      idx === 0 ? { ...c, password: `${c.password}-wrong` } : c
    );
    await assert.rejects(
      () => verifyCredentialsMatchSeedSql(tamperedCreds, firstSqlRaw),
      /CREDENTIALS_SQL_HASH_MISMATCH/
    );

    // 3. Rotasi eksplisit menghasilkan password & hash baru
    const rotated = await generateOrReuseSeedBundle({
      outPath,
      credentialsOutPath,
      fixture,
      eligibleMigrations: eligible,
      rotatePasswords: true,
      bcryptRounds: 4,
    });
    assert.equal(rotated.status, "ROTATED");
    assert.equal(rotated.credentialsWritten, true);
    assert.notEqual(rotated.report.bundleSha256, first.report.bundleSha256);
    assert.notEqual(fs.readFileSync(credentialsOutPath, "utf8"), firstCredRaw);

    // 4. File kredensial corrupt tidak boleh ditimpa diam-diam
    const corruptCredPath = path.join(tempDir, "corrupt.credentials.local");
    fs.writeFileSync(corruptCredPath, "{ invalid json", "utf8");
    await assert.rejects(
      () =>
        generateOrReuseSeedBundle({
          outPath: path.join(tempDir, "other_seed.sql"),
          credentialsOutPath: corruptCredPath,
          fixture,
          eligibleMigrations: eligible,
          bcryptRounds: 4,
        }),
      /INVALID_EXISTING_CREDENTIALS/
    );
    assert.equal(fs.readFileSync(corruptCredPath, "utf8"), "{ invalid json");

    // 5. SQL existing tanpa file kredensial tidak boleh ditimpa diam-diam
    await assert.rejects(
      () =>
        generateOrReuseSeedBundle({
          outPath,
          credentialsOutPath: path.join(tempDir, "missing.credentials.local"),
          fixture,
          eligibleMigrations: eligible,
          bcryptRounds: 4,
        }),
      /MISSING_CREDENTIALS_FOR_EXISTING_BUNDLE/
    );
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test("seed-dummy menghentikan eksekusi bila password_hash existing di database berbeda dengan bundle tanpa --rotate-passwords", async () => {
  const fixture = loadDummyMasterFixture();
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "sparta-seed-db-mismatch-"));

  try {
    const credPath = path.join(tempDir, "existing.credentials.local");
    const { credentials } = await generateDummyCredentialsWithHashes(fixture, { bcryptRounds: 4 });
    fs.writeFileSync(
      credPath,
      `${JSON.stringify({ accounts: credentials }, null, 2)}\n`,
      "utf8"
    );
    const loaded = loadExistingDummyCredentials(credPath, fixture);

    const mismatchClient = createSqlMockClient((sql) => {
      if (sql.includes("FROM pg_roles")) {
        return [{ db_name: "siaga_dummy", db_user: DUMMY_MIGRATOR_ROLE, is_superuser: false }];
      }
      if (sql.includes("has_stores_branch_code")) {
        return [{ has_stores_branch_code: false, has_users_branch_code: false, has_master_branches: false }];
      }
      if (sql.includes("SELECT id, password_hash FROM users")) {
        return [
          {
            id: loaded[0].id,
            password_hash: "$2a$12$000000000000000000000u9yJv7yJv7yJv7yJv7yJv7yJv7yJv7yG",
          },
        ];
      }
      return [];
    });

    await assert.rejects(
      () =>
        seedDummyMasterData(mismatchClient, fixture, {
          expectedDatabaseName: "siaga_dummy",
          bcryptRounds: 4,
          existingCredentials: loaded,
        }),
      /SEED_DB_HASH_MISMATCH/
    );
    assert.ok(
      mismatchClient.calls.every((c) => !/BEGIN|INSERT|UPDATE/i.test(c.sql)),
      "Seeding wajib berhenti sebelum membuka transaksi atau menulis data saat hash DB tidak cocok"
    );
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test("check-dummy-isolation juga memverifikasi isolasi role migrator ke semua database lain", async () => {
  const migratorClient = createSqlMockClient((sql) => {
    if (sql.includes("current_database() AS db_name")) {
      return [{ db_name: "siaga_dummy", db_user: DUMMY_MIGRATOR_ROLE, is_superuser: false }];
    }
    if (sql.includes("FROM pg_database d")) {
      return [
        { datname: "postgres", can_connect: true },
        { datname: "siaga", can_connect: true },
      ];
    }
    return [
      {
        rolsuper: false,
        rolcreatedb: false,
        rolcreaterole: false,
        rolinherit: false,
        rolreplication: false,
        rolbypassrls: false,
        has_schema_usage: true,
        has_schema_create: true,
        has_table_truncate: false,
        has_migration_ledger_write: true,
      },
    ];
  });

  const migratorAudit = await auditDummyRoleIsolation(migratorClient, {
    roleKind: "migrator",
    expectedDatabaseName: "siaga_dummy",
    probeDatabaseConnect: async (dbName) => ({
      outcome: "POLICY_REJECTED",
      rejected: true,
      errorCode: "28000",
      message: `pg_hba.conf rejects ${dbName}`,
    }),
  });
  assert.equal(migratorAudit.roleKind, "migrator");
  assert.equal(migratorAudit.otherDatabasesCheckedCount, 2);
  assert.equal(migratorAudit.actualDbProbeRejected, true);
  assert.equal(migratorAudit.isolationMechanism, "pg_hba_reject");
});

test("migration 001..017 dan bundle SQL konsisten LF tanpa CRLF serta tercakup .gitattributes", async () => {
  const allMigrations = await loadMigrationFiles();
  const { eligible } = selectEligibleDummyMigrations(allMigrations);
  assert.equal(eligible.length, 18);

  for (const mig of eligible) {
    assert.equal(
      mig.content.includes("\r\n"),
      false,
      `Migration ${mig.name} wajib memakai LF (tanpa CRLF)`
    );
  }

  const bundleSql = fs.readFileSync(DEFAULT_BUNDLE_OUTPUT_PATH, "utf8");
  assert.equal(bundleSql.includes("\r\n"), false);

  const gitattributes = fs.readFileSync(path.join(process.cwd(), ".gitattributes"), "utf8");
  const allMigrationsLf = gitattributes.includes("database/migrations/*.sql text eol=lf");
  assert.ok(allMigrationsLf || gitattributes.includes("database/migrations/00*.sql text eol=lf"));
  assert.ok(allMigrationsLf || gitattributes.includes("database/migrations/01[0-7]_*.sql text eol=lf"));
  assert.ok(gitattributes.includes("database/dummy/bundles/*.sql text eol=lf"));
});

test("isTestExecutionContext tetap mendeteksi runner tests/*.test.ts meskipun NODE_ENV diubah menjadi production", () => {
  const prevNodeEnv = process.env.NODE_ENV;
  const prevTestMode = process.env.SPARTA_TEST_MODE;
  try {
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    delete process.env.SPARTA_TEST_MODE;
    assert.equal(isTestExecutionContext(), true);
  } finally {
    if (prevNodeEnv === undefined) delete (process.env as Record<string, string | undefined>).NODE_ENV;
    else (process.env as Record<string, string | undefined>).NODE_ENV = prevNodeEnv;
    if (prevTestMode === undefined) delete process.env.SPARTA_TEST_MODE;
    else process.env.SPARTA_TEST_MODE = prevTestMode;
  }
});
