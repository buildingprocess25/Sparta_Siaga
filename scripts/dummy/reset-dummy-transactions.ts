import path from "node:path";
import { fileURLToPath } from "node:url";
import { Pool } from "pg";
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

export const PRESERVED_MASTER_TABLES = [
  "stores",
  "users",
  "role_permissions",
  "system_settings",
  "sparta_schema_migrations",
  "schema_migrations",
  "sparta_master_branches",
  "sparta_master_sync_state",
  "facilities",
  "integration_api_keys",
] as const;

/**
 * Daftar tabel transaksional dalam urutan DELETE FROM yang aman terhadap Foreign Key.
 * Tidak menggunakan TRUNCATE ... CASCADE agar master data tidak pernah ikut terhapus.
 */
export const TRANSACTIONAL_TABLES_IN_DELETE_ORDER = [
  "report_progress_photos",
  "report_progress_updates",
  "report_completion_approval_history",
  "report_completion_approvals",
  "report_instructions",
  "estimations",
  "report_estimation_routes",
  "report_distributions",
  "report_milestones",
  "report_approval_outbox",
  "incident_pic_history",
  "incident_repair_link_history",
  "incident_repair_links",
  "earthquake_reconciliation_audit",
  "earthquake_reconciliation_cases",
  "earthquake_facility_intensities",
  "earthquake_shakemaps",
  "earthquake_source_events",
  "integration_sync_logs",
  "notification_logs",
  "push_event_deliveries",
  "user_push_subscriptions",
  "user_sessions",
  "user_permission_overrides",
  "permission_audit_logs",
  "system_audit_logs",
  "facility_audit_logs",
  "facility_import_runs",
  "store_sync_history",
  "sparta_provisioning_state",
  "incidents",
  "earthquake_events",
] as const;

export interface ResetDummyTransactionsOptions {
  expectedDatabaseName: string;
  allowIsolatedDev?: boolean;
  dryRun?: boolean;
}

export interface ResetDummyTransactionsResult {
  databaseName: string;
  dbUser: string;
  dryRun: boolean;
  tableCounts: Record<string, number>;
  preservedCounts: {
    stores: number;
    users: number;
    incidents: number;
  };
}

export function assertNoMasterTableOverlap(): void {
  const preservedSet = new Set<string>(PRESERVED_MASTER_TABLES);
  for (const table of TRANSACTIONAL_TABLES_IN_DELETE_ORDER) {
    if (preservedSet.has(table)) {
      throw new Error(
        `FATAL_RESET_CONFIG: Tabel master '${table}' tidak boleh berada dalam daftar reset transaksional.`
      );
    }
  }
}

export async function resetDummyTransactions(
  client: DummyQueryable,
  options: ResetDummyTransactionsOptions
): Promise<ResetDummyTransactionsResult> {
  assertNoMasterTableOverlap();

  const conn = await assertDummyDatabaseConnection(client, {
    expectedDatabaseName: options.expectedDatabaseName,
    roleKind: "migrator",
    allowIsolatedDev: options.allowIsolatedDev,
    requireNonSuperuser: true,
  });

  const existingTables: string[] = [];
  for (const tableName of TRANSACTIONAL_TABLES_IN_DELETE_ORDER) {
    const { rows } = await client.query(
      "SELECT to_regclass($1) IS NOT NULL AS exists_flag",
      [`public.${tableName}`]
    );
    if (rows[0]?.exists_flag) {
      existingTables.push(tableName);
    }
  }

  const tableCounts: Record<string, number> = {};

  if (options.dryRun) {
    for (const tableName of existingTables) {
      const { rows } = await client.query(
        `SELECT COUNT(*)::int AS cnt FROM public."${tableName}"`
      );
      tableCounts[tableName] = Number(rows[0]?.cnt ?? 0);
    }
    const { rows: storeRows } = await client.query(
      "SELECT COUNT(*)::int AS cnt FROM public.stores"
    );
    const { rows: userRows } = await client.query(
      "SELECT COUNT(*)::int AS cnt FROM public.users"
    );
    const { rows: incRows } = await client.query(
      "SELECT COUNT(*)::int AS cnt FROM public.incidents"
    );
    return {
      databaseName: conn.databaseName,
      dbUser: conn.dbUser,
      dryRun: true,
      tableCounts,
      preservedCounts: {
        stores: Number(storeRows[0]?.cnt ?? 0),
        users: Number(userRows[0]?.cnt ?? 0),
        incidents: Number(incRows[0]?.cnt ?? 0),
      },
    };
  }

  await client.query("BEGIN");
  try {
    for (const tableName of existingTables) {
      const { rows } = await client.query(
        `WITH deleted AS (DELETE FROM public."${tableName}" RETURNING 1) SELECT COUNT(*)::int AS cnt FROM deleted`
      );
      tableCounts[tableName] = Number(rows[0]?.cnt ?? 0);
    }

    const { rows: storeRows } = await client.query(
      "SELECT COUNT(*)::int AS cnt FROM public.stores"
    );
    const { rows: userRows } = await client.query(
      "SELECT COUNT(*)::int AS cnt FROM public.users"
    );
    const { rows: incRows } = await client.query(
      "SELECT COUNT(*)::int AS cnt FROM public.incidents"
    );

    const storesCount = Number(storeRows[0]?.cnt ?? 0);
    const usersCount = Number(userRows[0]?.cnt ?? 0);
    const incidentsCount = Number(incRows[0]?.cnt ?? 0);

    if (storesCount !== 30 || usersCount !== 57 || incidentsCount !== 0) {
      throw new Error(
        `Invariant pasca-reset gagal (stores=${storesCount}, users=${usersCount}, incidents=${incidentsCount}); transaksi di-rollback.`
      );
    }

    await client.query("COMMIT");

    return {
      databaseName: conn.databaseName,
      dbUser: conn.dbUser,
      dryRun: false,
      tableCounts,
      preservedCounts: {
        stores: storesCount,
        users: usersCount,
        incidents: incidentsCount,
      },
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

async function main() {
  const flags = parseDummyCommonFlags(process.argv.slice(2));
  let isDryRun = false;

  for (const arg of flags.restArgs) {
    if (arg === "--dry-run") {
      isDryRun = true;
    } else {
      throw new Error(`Opsi tidak dikenal: '${arg}'.`);
    }
  }

  if (flags.help) {
    console.log(`
SPARTA SIAGA — Safe Dummy Transaction Reset

Usage:
  tsx scripts/dummy/reset-dummy-transactions.ts [options]

Options:
  --dry-run                     Hitung baris transaksional tanpa menghapus data
  --confirm-target=siaga_dummy  Wajib saat target bukan localhost
  --allow-isolated-dev          Izinkan uji ke Aiven sparta_siaga_isolated
`);
    return;
  }

  const { referenceProdDatabaseUrl } = loadDummyEnvFileOnly();
  const validated = validateDummyDatabaseUrl(process.env[DUMMY_MIGRATOR_ENV_VAR], {
    purpose: isDryRun ? "validate" : "reset",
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
    const result = await resetDummyTransactions(client, {
      expectedDatabaseName,
      allowIsolatedDev: flags.allowIsolatedDev,
      dryRun: isDryRun,
    });
    console.log(JSON.stringify(result, null, 2));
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
    console.error("[DummyReset] Gagal:", error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
