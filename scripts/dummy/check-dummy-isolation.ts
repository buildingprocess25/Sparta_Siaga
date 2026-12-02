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
import { areSameDatabaseCredentials } from "../../lib/environment-policy";

export type { DummyRoleKind };

export type IsolationProbeOutcome =
  | "POLICY_REJECTED"
  | "CONNECTION_ERROR"
  | "CONNECTED_UNEXPECTEDLY";

export interface DatabaseProbeResult {
  outcome: IsolationProbeOutcome;
  rejected: boolean;
  errorCode?: string;
  message?: string;
}

export type DummyIsolationMechanism =
  | "pg_hba_reject"
  | "database_privilege_revoked"
  | "no_other_databases";

export interface OtherDatabaseAuditEntry {
  databaseName: string;
  catalogCanConnect: boolean;
  probeOutcome: IsolationProbeOutcome | "SKIPPED_CATALOG_DENIED";
  errorCode?: string;
  isolationMechanism: Exclude<DummyIsolationMechanism, "no_other_databases">;
}

export interface IsolationAuditResult {
  roleKind: DummyRoleKind;
  databaseName: string;
  dbUser: string;
  roleAttributesOk: boolean;
  appWriteOnlyOk: boolean;
  otherDatabasesCheckedCount: number;
  actualDbPresent: boolean;
  actualDbConnectPrivilege: boolean | null;
  actualDbProbeRejected: boolean | null;
  isolationMechanism: DummyIsolationMechanism;
  otherDatabaseAudits: OtherDatabaseAuditEntry[];
  checks: string[];
}

const AUTHORIZATION_REJECTION_SQLSTATES = new Set(["42501", "28000"]);

const TRANSIENT_OR_TRANSPORT_ERROR_CODES = new Set([
  "ETIMEDOUT",
  "ECONNREFUSED",
  "ECONNRESET",
  "EPIPE",
  "ENOTFOUND",
  "EAI_AGAIN",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "ERR_TLS_CERT_ALTNAME_INVALID",
  "DEPTH_ZERO_SELF_SIGNED_CERT",
  "SELF_SIGNED_CERT_IN_CHAIN",
  "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
  "28P01",
  "08001",
  "08006",
  "57P03",
]);

/**
 * Membedakan penolakan otorisasi PostgreSQL yang sah (SQLSTATE 42501 / 28000)
 * dari gangguan jaringan, timeout, DNS, SSL, atau password salah.
 * Gangguan koneksi TIDAK PERNAH dianggap sebagai bukti isolasi.
 */
export function classifyPostgresIsolationProbeError(
  error: unknown
): DatabaseProbeResult {
  const errObj = (error && typeof error === "object" ? error : {}) as {
    code?: unknown;
    message?: unknown;
  };
  const code = typeof errObj.code === "string" ? errObj.code.trim().toUpperCase() : undefined;
  const message =
    typeof errObj.message === "string"
      ? errObj.message
      : error instanceof Error
        ? error.message
        : String(error);

  if (code && TRANSIENT_OR_TRANSPORT_ERROR_CODES.has(code)) {
    return {
      outcome: "CONNECTION_ERROR",
      rejected: false,
      errorCode: code,
      message,
    };
  }

  if (code && AUTHORIZATION_REJECTION_SQLSTATES.has(code)) {
    return {
      outcome: "POLICY_REJECTED",
      rejected: true,
      errorCode: code,
      message,
    };
  }

  return {
    outcome: "CONNECTION_ERROR",
    rejected: false,
    errorCode: code,
    message,
  };
}

export async function auditDummyRoleIsolation(
  client: DummyQueryable,
  options: {
    roleKind: DummyRoleKind;
    expectedDatabaseName: string;
    allowIsolatedDev?: boolean;
    actualProdDbName?: string;
    probeDatabaseConnect?: (databaseName: string) => Promise<DatabaseProbeResult>;
  }
): Promise<IsolationAuditResult> {
  const actualProdDbName = options.actualProdDbName || "siaga";
  const checks: string[] = [];

  const conn = await assertDummyDatabaseConnection(client, {
    expectedDatabaseName: options.expectedDatabaseName,
    roleKind: options.roleKind,
    allowIsolatedDev: options.allowIsolatedDev,
    requireNonSuperuser: true,
  });
  checks.push(
    `Terkoneksi ke '${conn.databaseName}' sebagai role non-superuser '${conn.dbUser}'`
  );

  const { rows: roleRows } = await client.query(`
    SELECT
      r.rolsuper,
      r.rolcreatedb,
      r.rolcreaterole,
      r.rolinherit,
      r.rolreplication,
      r.rolbypassrls,
      has_schema_privilege(current_user, 'public', 'USAGE') AS has_schema_usage,
      has_schema_privilege(current_user, 'public', 'CREATE') AS has_schema_create,
      EXISTS (
        SELECT 1
        FROM information_schema.tables t
        WHERE t.table_schema = 'public'
          AND t.table_type = 'BASE TABLE'
          AND has_table_privilege(
            current_user,
            quote_ident(t.table_schema) || '.' || quote_ident(t.table_name),
            'TRUNCATE'
          )
      ) AS has_table_truncate,
      CASE
        WHEN to_regclass('public.sparta_schema_migrations') IS NOT NULL THEN (
          has_table_privilege(current_user, 'public.sparta_schema_migrations', 'INSERT')
          OR has_table_privilege(current_user, 'public.sparta_schema_migrations', 'UPDATE')
          OR has_table_privilege(current_user, 'public.sparta_schema_migrations', 'DELETE')
          OR has_table_privilege(current_user, 'public.sparta_schema_migrations', 'TRUNCATE')
        )
        ELSE FALSE
      END AS has_migration_ledger_write
    FROM pg_roles r
    WHERE r.rolname = current_user
  `);

  const row = roleRows[0];
  if (!row) {
    throw new Error("FATAL_ISOLATION_CHECK: Metadata role PostgreSQL tidak ditemukan.");
  }

  const isPrivileged =
    Boolean(row.rolsuper) ||
    Boolean(row.rolcreatedb) ||
    Boolean(row.rolcreaterole) ||
    Boolean(row.rolinherit) ||
    Boolean(row.rolreplication) ||
    Boolean(row.rolbypassrls);

  if (isPrivileged) {
    throw new Error(
      `FATAL_ISOLATION_CHECK: Role '${conn.dbUser}' memiliki atribut hak istimewa (super/createdb/createrole/inherit/replication/bypassrls).`
    );
  }
  checks.push(
    "Atribut role minimum (NOSUPERUSER, NOCREATEDB, NOCREATEROLE, NOINHERIT, NOREPLICATION, NOBYPASSRLS) valid"
  );

  if (options.roleKind === "app") {
    if (!Boolean(row.has_schema_usage)) {
      throw new Error(
        `FATAL_ISOLATION_CHECK: Role app '${conn.dbUser}' belum memiliki USAGE pada schema public.`
      );
    }
    if (Boolean(row.has_schema_create)) {
      throw new Error(
        `FATAL_ISOLATION_CHECK: Role app '${conn.dbUser}' masih memiliki hak DDL CREATE pada schema public.`
      );
    }
    if (Boolean(row.has_table_truncate)) {
      throw new Error(
        `FATAL_ISOLATION_CHECK: Role app '${conn.dbUser}' masih memiliki hak TRUNCATE pada tabel public.`
      );
    }
    if (Boolean(row.has_migration_ledger_write)) {
      throw new Error(
        `FATAL_ISOLATION_CHECK: Role app '${conn.dbUser}' tidak boleh memiliki hak tulis (INSERT/UPDATE/DELETE/TRUNCATE) pada public.sparta_schema_migrations.`
      );
    }
    checks.push(
      "Role app tidak memiliki hak DDL CREATE, TRUNCATE, maupun tulis ke sparta_schema_migrations"
    );
  }

  const { rows: otherDbRows } = await client.query(`
    SELECT
      d.datname,
      has_database_privilege(current_user, d.datname, 'CONNECT') AS can_connect
    FROM pg_database d
    WHERE d.datistemplate = FALSE
      AND d.datname <> current_database()
    ORDER BY d.datname ASC
  `);

  const otherDatabaseAudits: OtherDatabaseAuditEntry[] = [];

  for (const dbRow of otherDbRows) {
    const targetDb = String(dbRow.datname || "").trim();
    if (!targetDb) continue;
    const catalogCanConnect = Boolean(dbRow.can_connect);

    if (options.probeDatabaseConnect) {
      const probe = await options.probeDatabaseConnect(targetDb);
      if (probe.outcome === "CONNECTED_UNEXPECTEDLY" || (!probe.rejected && probe.outcome !== "CONNECTION_ERROR")) {
        throw new Error(
          `FATAL_ISOLATION_CHECK: Probe koneksi ke database '${targetDb}' sebagai '${conn.dbUser}' BERHASIL padahal wajib DITOLAK!`
        );
      }
      if (probe.outcome === "CONNECTION_ERROR") {
        throw new Error(
          `FATAL_ISOLATION_PROBE_ERROR: Probe ke '${targetDb}' mengalami gangguan koneksi/jaringan/SSL/auth (${probe.errorCode || "UNKNOWN"}: ${probe.message || "error"}), BUKAN penolakan otorisasi yang valid.`
        );
      }
      otherDatabaseAudits.push({
        databaseName: targetDb,
        catalogCanConnect,
        probeOutcome: probe.outcome,
        errorCode: probe.errorCode,
        isolationMechanism: catalogCanConnect
          ? "pg_hba_reject"
          : "database_privilege_revoked",
      });
    } else if (catalogCanConnect) {
      throw new Error(
        `FATAL_ISOLATION_CHECK: Hak CONNECT pada database '${targetDb}' masih aktif di katalog untuk '${conn.dbUser}' dan probe koneksi tidak dijalankan.`
      );
    } else {
      otherDatabaseAudits.push({
        databaseName: targetDb,
        catalogCanConnect: false,
        probeOutcome: "SKIPPED_CATALOG_DENIED",
        isolationMechanism: "database_privilege_revoked",
      });
    }
  }

  const actualAudit = otherDatabaseAudits.find(
    (entry) => entry.databaseName === actualProdDbName
  );
  const actualDbPresent = Boolean(actualAudit);
  const actualDbConnectPrivilege = actualAudit
    ? actualAudit.catalogCanConnect
    : null;
  const actualDbProbeRejected = actualAudit
    ? actualAudit.probeOutcome === "POLICY_REJECTED"
      ? true
      : actualAudit.probeOutcome === "SKIPPED_CATALOG_DENIED"
        ? null
        : false
    : null;

  let isolationMechanism: DummyIsolationMechanism = "no_other_databases";
  if (otherDatabaseAudits.length > 0) {
    isolationMechanism = otherDatabaseAudits.some(
      (a) => a.isolationMechanism === "pg_hba_reject"
    )
      ? "pg_hba_reject"
      : "database_privilege_revoked";
    checks.push(
      `Seluruh ${otherDatabaseAudits.length} database lain pada server (${otherDatabaseAudits
        .map((a) => a.databaseName)
        .join(", ")}) terverifikasi menolak akses '${conn.dbUser}' (${isolationMechanism})`
    );
  } else {
    checks.push("Tidak ada database non-template lain pada server target");
  }

  return {
    roleKind: options.roleKind,
    databaseName: conn.databaseName,
    dbUser: conn.dbUser,
    roleAttributesOk: true,
    appWriteOnlyOk: true,
    otherDatabasesCheckedCount: otherDatabaseAudits.length,
    actualDbPresent,
    actualDbConnectPrivilege,
    actualDbProbeRejected,
    isolationMechanism,
    otherDatabaseAudits,
    checks,
  };
}

async function probePostgresConnectRejected(
  dummyUrl: string,
  targetDbName: string
): Promise<DatabaseProbeResult> {
  const probeUrl = new URL(dummyUrl);
  probeUrl.pathname = `/${encodeURIComponent(targetDbName)}`;
  const pool = new Pool(buildDummyPoolConfig(probeUrl.toString()));
  try {
    const client = await pool.connect();
    try {
      await client.query("SELECT 1");
      return { outcome: "CONNECTED_UNEXPECTEDLY", rejected: false };
    } finally {
      client.release();
    }
  } catch (error) {
    return classifyPostgresIsolationProbeError(error);
  } finally {
    await pool.end().catch(() => {});
  }
}

async function auditSingleUrl(
  rawUrl: string,
  envVarName: string,
  roleKind: DummyRoleKind,
  options: { allowIsolatedDev: boolean; referenceProdDatabaseUrl?: string }
): Promise<IsolationAuditResult> {
  const validated = validateDummyDatabaseUrl(rawUrl, {
    purpose: "isolation",
    roleKind,
    allowIsolatedDev: options.allowIsolatedDev,
    referenceProdDatabaseUrl: options.referenceProdDatabaseUrl,
    envVarName,
  });

  if (
    options.referenceProdDatabaseUrl &&
    areSameDatabaseCredentials(validated.url, options.referenceProdDatabaseUrl)
  ) {
    throw new Error(
      `FATAL_ISOLATION_CHECK: ${envVarName} memakai kredensial yang sama dengan DATABASE_URL Production.`
    );
  }

  const expectedDatabaseName =
    options.allowIsolatedDev && validated.databaseName === ISOLATED_DEV_DATABASE_NAME
      ? ISOLATED_DEV_DATABASE_NAME
      : ALLOWED_DUMMY_DATABASE_NAME;

  const pool = new Pool(buildDummyPoolConfig(validated.url));
  const client = await pool.connect();
  try {
    return await auditDummyRoleIsolation(client, {
      roleKind,
      expectedDatabaseName,
      allowIsolatedDev: options.allowIsolatedDev,
      actualProdDbName: "siaga",
      probeDatabaseConnect: (dbName) =>
        probePostgresConnectRejected(validated.url, dbName),
    });
  } finally {
    client.release();
    await pool.end();
  }
}

async function main() {
  const flags = parseDummyCommonFlags(process.argv.slice(2));
  let allowSingleRole = false;

  for (const arg of flags.restArgs) {
    if (arg === "--single-role") {
      allowSingleRole = true;
    } else {
      throw new Error(`Opsi tidak dikenal: '${arg}'.`);
    }
  }

  if (flags.help) {
    console.log(`
SPARTA SIAGA — Dummy Database Isolation Checker

Usage:
  tsx scripts/dummy/check-dummy-isolation.ts [--allow-isolated-dev] [--single-role]
`);
    return;
  }

  const { referenceProdDatabaseUrl } = loadDummyEnvFileOnly();
  const appUrl = process.env[DUMMY_APP_ENV_VAR]?.trim();
  const migratorUrl = process.env[DUMMY_MIGRATOR_ENV_VAR]?.trim();

  if (!appUrl) {
    throw new Error(
      `FATAL_DUMMY_DB_GUARD: ${DUMMY_APP_ENV_VAR} wajib diisi untuk audit isolasi role runtime dummy.`
    );
  }
  if (!migratorUrl && !allowSingleRole) {
    throw new Error(
      `FATAL_DUMMY_DB_GUARD: ${DUMMY_MIGRATOR_ENV_VAR} wajib diisi agar kedua role (siaga_dummy_app dan siaga_dummy_migrator) diaudit (atau gunakan --single-role).`
    );
  }

  const results: IsolationAuditResult[] = [];
  results.push(
    await auditSingleUrl(appUrl, DUMMY_APP_ENV_VAR, "app", {
      allowIsolatedDev: flags.allowIsolatedDev,
      referenceProdDatabaseUrl,
    })
  );

  if (migratorUrl) {
    results.push(
      await auditSingleUrl(migratorUrl, DUMMY_MIGRATOR_ENV_VAR, "migrator", {
        allowIsolatedDev: flags.allowIsolatedDev,
        referenceProdDatabaseUrl,
      })
    );
  }

  console.log(JSON.stringify({ isolated: true, results }, null, 2));
}

const isMainModule =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMainModule) {
  main().catch((error) => {
    console.error("[DummyIsolation] Gagal:", error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
