import path from "node:path";
import { fileURLToPath } from "node:url";
import { Pool } from "pg";
import {
  ADVISORY_LOCK_ID,
  DEFERRED_MIGRATIONS,
  loadMigrationFiles,
  verifyReportApprovalOutboxCompatibility,
} from "../migrate-production.mjs";
import {
  ALLOWED_DUMMY_DATABASE_NAME,
  DUMMY_MIGRATOR_ENV_VAR,
  DummyQueryable,
  ISOLATED_DEV_DATABASE_NAME,
  assertDummyDatabaseConnection,
  buildDummyPoolConfig,
  loadDummyEnvFileOnly,
  parseDummyCommonFlags,
  validateDummyDatabaseUrl,
} from "../../lib/dummy/dummy-db-guard";

export interface DummyMigrationEntry {
  name: string;
  fullPath: string;
  content: string;
  checksum: string;
}

export interface RunDummyMigrationsOptions {
  expectedDatabaseName: string;
  allowIsolatedDev?: boolean;
  includeDeferred?: boolean;
  migrations?: DummyMigrationEntry[];
  logger?: Pick<Console, "log" | "warn">;
}

export interface RunDummyMigrationsResult {
  databaseName: string;
  dbUser: string;
  applied: string[];
  skippedAlreadyApplied: string[];
  skippedDeferred: string[];
}

export async function runDummyMigrations(
  client: DummyQueryable,
  options: RunDummyMigrationsOptions
): Promise<RunDummyMigrationsResult> {
  const logger = options.logger ?? console;
  const conn = await assertDummyDatabaseConnection(client, {
    expectedDatabaseName: options.expectedDatabaseName,
    roleKind: "migrator",
    allowIsolatedDev: options.allowIsolatedDev,
    requireNonSuperuser: true,
  });

  const allMigrations =
    options.migrations ?? ((await loadMigrationFiles()) as DummyMigrationEntry[]);

  const eligibleMigrations: DummyMigrationEntry[] = [];
  const skippedDeferred: string[] = [];

  for (const migration of allMigrations) {
    if (!options.includeDeferred && DEFERRED_MIGRATIONS.has(migration.name)) {
      skippedDeferred.push(migration.name);
      continue;
    }
    eligibleMigrations.push(migration);
  }

  await client.query("SELECT pg_advisory_lock($1)", [ADVISORY_LOCK_ID]);
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS sparta_schema_migrations (
        name VARCHAR(255) PRIMARY KEY,
        checksum VARCHAR(64) NOT NULL,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const { rows: appliedRows } = await client.query(
      "SELECT name, checksum FROM sparta_schema_migrations ORDER BY name ASC"
    );
    const appliedMap = new Map<string, string>(
      appliedRows.map((row) => [String(row.name), String(row.checksum)])
    );

    for (const [appliedName, recordedChecksum] of appliedMap.entries()) {
      const local = allMigrations.find((m) => m.name === appliedName);
      if (local && local.checksum !== recordedChecksum) {
        throw new Error(
          `Checksum drift terdeteksi pada migration '${appliedName}' (DB: ${recordedChecksum}, lokal: ${local.checksum}).`
        );
      }
    }

    const pending = eligibleMigrations.filter((m) => !appliedMap.has(m.name));
    const skippedAlreadyApplied = eligibleMigrations
      .filter((m) => appliedMap.has(m.name))
      .map((m) => m.name);

    const pending015 = pending.find((m) => m.name.startsWith("015_"));
    if (pending015) {
      await verifyReportApprovalOutboxCompatibility(client);
    }

    const applied: string[] = [];
    for (const migration of pending) {
      logger.log(`[DummyMigrate] Menerapkan '${migration.name}' pada '${conn.databaseName}'...`);
      await client.query("BEGIN");
      try {
        await client.query(migration.content);
        await client.query(
          "INSERT INTO sparta_schema_migrations (name, checksum) VALUES ($1, $2)",
          [migration.name, migration.checksum]
        );
        await client.query("COMMIT");
        applied.push(migration.name);
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
    }

    return {
      databaseName: conn.databaseName,
      dbUser: conn.dbUser,
      applied,
      skippedAlreadyApplied,
      skippedDeferred,
    };
  } finally {
    try {
      await client.query("SELECT pg_advisory_unlock($1)", [ADVISORY_LOCK_ID]);
    } catch {
      // Abaikan kegagalan unlock bila koneksi sudah terputus
    }
  }
}

async function main() {
  const flags = parseDummyCommonFlags(process.argv.slice(2));
  let isPlanOnly = false;
  let includeDeferred = false;

  for (const arg of flags.restArgs) {
    if (arg === "--plan") {
      isPlanOnly = true;
    } else if (arg === "--include-deferred") {
      includeDeferred = true;
    } else {
      throw new Error(`Opsi tidak dikenal: '${arg}'.`);
    }
  }

  if (flags.help) {
    console.log(`
SPARTA SIAGA — Dummy Database Migration Runner

Usage:
  tsx scripts/dummy/migrate-dummy.ts [options]

Options:
  --plan                        Tampilkan daftar migration eligible & deferred tanpa koneksi DB
  --confirm-target=siaga_dummy  Wajib saat target bukan localhost
  --allow-isolated-dev          Izinkan uji ke Aiven sparta_siaga_isolated
  --include-deferred            Sertakan migration deferred (default: hanya 001..017)
`);
    return;
  }

  const allMigrations = (await loadMigrationFiles()) as DummyMigrationEntry[];
  if (isPlanOnly) {
    for (const migration of allMigrations) {
      const deferred = !includeDeferred && DEFERRED_MIGRATIONS.has(migration.name);
      console.log(`${deferred ? "DEFERRED" : "ELIGIBLE"} ${migration.name}`);
    }
    return;
  }

  const { referenceProdDatabaseUrl } = loadDummyEnvFileOnly();
  const validated = validateDummyDatabaseUrl(process.env[DUMMY_MIGRATOR_ENV_VAR], {
    purpose: "migrate",
    roleKind: "migrator",
    allowIsolatedDev: flags.allowIsolatedDev,
    confirmTarget: flags.confirmTarget,
    referenceProdDatabaseUrl,
    envVarName: DUMMY_MIGRATOR_ENV_VAR,
  });

  const expectedDatabaseName =
    flags.allowIsolatedDev && validated.databaseName === ISOLATED_DEV_DATABASE_NAME
      ? ISOLATED_DEV_DATABASE_NAME
      : ALLOWED_DUMMY_DATABASE_NAME;

  const pool = new Pool(buildDummyPoolConfig(validated.url));
  const client = await pool.connect();
  try {
    const result = await runDummyMigrations(client, {
      expectedDatabaseName,
      allowIsolatedDev: flags.allowIsolatedDev,
      includeDeferred,
      migrations: allMigrations,
    });
    console.log(
      `[DummyMigrate] Selesai pada '${result.databaseName}' (${result.dbUser}): ` +
        `applied=${result.applied.length}, already_applied=${result.skippedAlreadyApplied.length}, ` +
        `deferred_skipped=${result.skippedDeferred.length}.`
    );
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
    console.error("[DummyMigrate] Gagal:", error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
