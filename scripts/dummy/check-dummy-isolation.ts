import path from "node:path";
import { fileURLToPath } from "node:url";
import { Pool } from "pg";
import {
  ALLOWED_DUMMY_DATABASE_NAME,
  DUMMY_APP_ENV_VAR,
  DUMMY_MIGRATOR_ENV_VAR,
  DummyQueryable,
  ISOLATED_DEV_DATABASE_NAME,
  assertDummyDatabaseConnection,
  buildDummyPoolConfig,
  loadDummyEnvFileOnly,
  parseDummyCommonFlags,
  validateDummyDatabaseUrl,
} from "../../lib/dummy/dummy-db-guard";
import { areSameDatabaseCredentials } from "../../lib/environment-policy";

export type DummyRoleKind = "app" | "migrator";

export interface ActualDbProbeResult {
  rejected: boolean;
  errorCode?: string;
  message?: string;
}

export type DummyIsolationMechanism =
  | "pg_hba_reject"
  | "database_privilege_revoked"
  | "actual_db_absent";

export interface IsolationAuditResult {
  roleKind: DummyRoleKind;
  databaseName: string;
  dbUser: string;
  roleAttributesOk: boolean;
  appWriteOnlyOk: boolean;
  actualDbPresent: boolean;
  actualDbConnectPrivilege: boolean | null;
  actualDbProbeRejected: boolean | null;
  isolationMechanism: DummyIsolationMechanism;
  checks: string[];
}

export async function auditDummyRoleIsolation(
  client: DummyQueryable,
  options: {
    roleKind: DummyRoleKind;
    expectedDatabaseName: string;
    allowIsolatedDev?: boolean;
    actualProdDbName?: string;
    probeActualDbConnect?: () => Promise<ActualDbProbeResult>;
  }
): Promise<IsolationAuditResult> {
  const actualProdDbName = options.actualProdDbName || "siaga";
  const checks: string[] = [];

  const conn = await assertDummyDatabaseConnection(client, {
    expectedDatabaseName: options.expectedDatabaseName,
    allowIsolatedDev: options.allowIsolatedDev,
    requireNonSuperuser: true,
  });
  checks.push(`Terkoneksi ke '${conn.databaseName}' sebagai role non-superuser '${conn.dbUser}'`);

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
      END AS has_migration_ledger_write,
      EXISTS (SELECT 1 FROM pg_database WHERE datname = $1) AS actual_db_exists,
      CASE
        WHEN EXISTS (SELECT 1 FROM pg_database WHERE datname = $1)
          THEN has_database_privilege(current_user, $1, 'CONNECT')
        ELSE FALSE
      END AS can_connect_actual_db
    FROM pg_roles r
    WHERE r.rolname = current_user
  `, [actualProdDbName]);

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
  checks.push("Atribut role minimum (NOSUPERUSER, NOCREATEDB, NOCREATEROLE, NOINHERIT, NOREPLICATION, NOBYPASSRLS) valid");

  if (options.roleKind === "app") {
    if (!Boolean(row.has_schema_usage)) {
      throw new Error(`FATAL_ISOLATION_CHECK: Role app '${conn.dbUser}' belum memiliki USAGE pada schema public.`);
    }
    if (Boolean(row.has_schema_create)) {
      throw new Error(`FATAL_ISOLATION_CHECK: Role app '${conn.dbUser}' masih memiliki hak DDL CREATE pada schema public.`);
    }
    if (Boolean(row.has_table_truncate)) {
      throw new Error(`FATAL_ISOLATION_CHECK: Role app '${conn.dbUser}' masih memiliki hak TRUNCATE pada tabel public.`);
    }
    if (Boolean(row.has_migration_ledger_write)) {
      throw new Error(
        `FATAL_ISOLATION_CHECK: Role app '${conn.dbUser}' tidak boleh memiliki hak tulis (INSERT/UPDATE/DELETE/TRUNCATE) pada public.sparta_schema_migrations.`
      );
    }
    checks.push("Role app tidak memiliki hak DDL CREATE, TRUNCATE, maupun tulis ke sparta_schema_migrations");
  }

  const actualDbPresent = Boolean(row.actual_db_exists);
  const actualDbConnectPrivilege = actualDbPresent
    ? Boolean(row.can_connect_actual_db)
    : null;

  let actualDbProbeRejected: boolean | null = null;
  let isolationMechanism: DummyIsolationMechanism = "actual_db_absent";

  if (actualDbPresent) {
    if (options.probeActualDbConnect) {
      const probe = await options.probeActualDbConnect();
      actualDbProbeRejected = probe.rejected;
      if (!probe.rejected) {
        throw new Error(
          `FATAL_ISOLATION_CHECK: Probe koneksi langsung ke '${actualProdDbName}' sebagai '${conn.dbUser}' BERHASIL padahal wajib DITOLAK!`
        );
      }
      isolationMechanism = actualDbConnectPrivilege
        ? "pg_hba_reject"
        : "database_privilege_revoked";
      checks.push(
        `Probe koneksi langsung ke '${actualProdDbName}' ditolak (${probe.errorCode || "rejected"}; mekanisme: ${isolationMechanism})`
      );
    } else if (actualDbConnectPrivilege) {
      throw new Error(
        `FATAL_ISOLATION_CHECK: Hak CONNECT pada '${actualProdDbName}' masih aktif di katalog (via PUBLIC) dan probe koneksi tidak dijalankan. Terapkan aturan reject pada pg_hba.conf (lihat database/dummy/03_harden_actual_db_isolation.sql) lalu jalankan audit dengan probe koneksi.`
      );
    } else {
      isolationMechanism = "database_privilege_revoked";
      checks.push(`Hak CONNECT pada '${actualProdDbName}' tercatat FALSE di katalog pg_database`);
    }
  } else {
    checks.push(`Database aktual '${actualProdDbName}' tidak ada di server target ini`);
  }

  return {
    roleKind: options.roleKind,
    databaseName: conn.databaseName,
    dbUser: conn.dbUser,
    roleAttributesOk: true,
    appWriteOnlyOk: true,
    actualDbPresent,
    actualDbConnectPrivilege,
    actualDbProbeRejected,
    isolationMechanism,
    checks,
  };
}

async function probePostgresConnectRejected(
  dummyUrl: string,
  actualDbName: string
): Promise<ActualDbProbeResult> {
  const probeUrl = new URL(dummyUrl);
  probeUrl.pathname = `/${actualDbName}`;
  const pool = new Pool(buildDummyPoolConfig(probeUrl.toString()));
  try {
    const client = await pool.connect();
    try {
      await client.query("SELECT 1");
      return { rejected: false };
    } finally {
      client.release();
    }
  } catch (error) {
    const pgErr = error as { code?: string; message?: string };
    return {
      rejected: true,
      errorCode: pgErr.code,
      message: pgErr.message,
    };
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
      probeActualDbConnect: () => probePostgresConnectRejected(validated.url, "siaga"),
    });
  } finally {
    client.release();
    await pool.end();
  }
}

async function main() {
  const flags = parseDummyCommonFlags(process.argv.slice(2));
  if (flags.restArgs.length > 0) {
    throw new Error(`Opsi tidak dikenal: '${flags.restArgs[0]}'.`);
  }

  if (flags.help) {
    console.log(`
SPARTA SIAGA — Dummy Database Isolation Checker

Usage:
  tsx scripts/dummy/check-dummy-isolation.ts [--allow-isolated-dev]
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
