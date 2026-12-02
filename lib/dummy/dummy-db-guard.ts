import fs from "node:fs";
import path from "node:path";
import type { PoolConfig } from "pg";
import { areSameDatabaseCredentials } from "../environment-policy";

export const DUMMY_MIGRATOR_ENV_VAR = "SPARTA_DUMMY_MIGRATOR_DATABASE_URL";
export const DUMMY_APP_ENV_VAR = "SPARTA_DUMMY_DATABASE_URL";
export const DUMMY_MIGRATOR_ROLE = "siaga_dummy_migrator";
export const DUMMY_APP_ROLE = "siaga_dummy_app";
export const ALLOWED_DUMMY_DATABASE_NAME = "siaga_dummy";
export const ISOLATED_DEV_DATABASE_NAME = "sparta_siaga_isolated";

export type DummyRoleKind = "migrator" | "app";

export const FORBIDDEN_DATABASE_NAMES = new Set([
  "siaga",
  "postgres",
  "template0",
  "template1",
  "sparta",
  "sparta_login",
  "maintenance",
  "building",
  "energy",
  "engineering",
  "grk",
]);

export type DummyDbPurpose =
  | "migrate"
  | "seed"
  | "reset"
  | "validate"
  | "isolation"
  | "runtime";

export interface ValidatedDummyTarget {
  url: string;
  host: string;
  port: string;
  databaseName: string;
  username: string;
  isLocalHost: boolean;
}

export interface DummyQueryable {
  query(sql: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
}

export interface DummyEnvLoadResult {
  referenceProdDatabaseUrl?: string;
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);
const LOCAL_DUMMY_DB_REGEX = /^sparta_siaga_dummy(?:_[a-z0-9_]+)?$/i;

function unquoteEnvValue(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

/**
 * Memuat hanya variabel environment khusus dummy dan konfigurasi SSL dari `.env.local` / `.env`.
 * TIDAK PERNAH memuat `DATABASE_URL` ke target dummy (hanya mengembalikan referensi terpisah untuk validasi anti-reuse).
 */
export function loadDummyEnvFileOnly(
  cwd: string = process.cwd()
): DummyEnvLoadResult {
  let referenceProdDatabaseUrl = process.env.DATABASE_URL?.trim() || undefined;

  for (const filename of [".env.local", ".env"]) {
    const fullPath = path.join(cwd, filename);
    if (!fs.existsSync(fullPath)) continue;

    const content = fs.readFileSync(fullPath, "utf8");
    for (const line of content.split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)?\s*$/);
      if (!match) continue;
      const key = match[1];
      const value = unquoteEnvValue(match[2] || "");

      if (key === "DATABASE_URL" && value && !referenceProdDatabaseUrl) {
        referenceProdDatabaseUrl = value;
        continue;
      }

      const isAllowedDummyKey =
        key.startsWith("SPARTA_DUMMY_") ||
        key.startsWith("DATABASE_SSL_") ||
        key === "SPARTA_ISOLATED_TEST_DATABASE_URL";

      if (isAllowedDummyKey && !process.env[key]) {
        process.env[key] = value;
      }
    }
  }

  return { referenceProdDatabaseUrl };
}

function sameServerAndUser(urlA: string, urlB: string): boolean {
  try {
    const a = new URL(urlA);
    const b = new URL(urlB);
    return (
      a.hostname.toLowerCase() === b.hostname.toLowerCase() &&
      (a.port || "5432") === (b.port || "5432") &&
      decodeURIComponent(a.username).toLowerCase() ===
        decodeURIComponent(b.username).toLowerCase()
    );
  } catch {
    return false;
  }
}

export function resolveRequiredDummyRole(
  databaseName: string,
  options: {
    roleKind?: DummyRoleKind;
    expectedRole?: string;
    purpose?: DummyDbPurpose;
    envVarName?: string;
  }
): string | null {
  if (databaseName !== ALLOWED_DUMMY_DATABASE_NAME) {
    return null;
  }
  if (options.expectedRole) {
    return options.expectedRole;
  }
  if (options.roleKind === "migrator") {
    return DUMMY_MIGRATOR_ROLE;
  }
  if (options.roleKind === "app") {
    return DUMMY_APP_ROLE;
  }
  if (options.envVarName === DUMMY_APP_ENV_VAR) {
    return DUMMY_APP_ROLE;
  }
  if (options.envVarName === DUMMY_MIGRATOR_ENV_VAR) {
    return DUMMY_MIGRATOR_ROLE;
  }
  if (options.purpose === "runtime") {
    return DUMMY_APP_ROLE;
  }
  if (
    options.purpose === "migrate" ||
    options.purpose === "seed" ||
    options.purpose === "reset"
  ) {
    return DUMMY_MIGRATOR_ROLE;
  }
  return null;
}

export function validateDummyDatabaseUrl(
  rawUrl: string | undefined,
  options: {
    purpose: DummyDbPurpose;
    roleKind?: DummyRoleKind;
    allowIsolatedDev?: boolean;
    confirmTarget?: string | null;
    referenceProdDatabaseUrl?: string | null;
    envVarName?: string;
  }
): ValidatedDummyTarget {
  const envLabel = options.envVarName || DUMMY_MIGRATOR_ENV_VAR;
  const trimmed = rawUrl?.trim();
  if (!trimmed) {
    throw new Error(
      `FATAL_DUMMY_DB_GUARD: ${envLabel} wajib diisi. Fallback ke DATABASE_URL Production dilarang keras.`
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(
      `FATAL_DUMMY_DB_GUARD: ${envLabel} bukan URL PostgreSQL yang valid.`
    );
  }

  if (parsed.protocol !== "postgresql:" && parsed.protocol !== "postgres:") {
    throw new Error(
      `FATAL_DUMMY_DB_GUARD: Protokol URL harus postgresql:// atau postgres:// (ditemukan '${parsed.protocol}').`
    );
  }

  const host = parsed.hostname.trim().toLowerCase();
  const port = parsed.port || "5432";
  const username = decodeURIComponent(parsed.username || "").trim();
  const databaseName = decodeURIComponent(parsed.pathname || "")
    .replace(/^\/+/, "")
    .trim();

  if (!host || !username || !databaseName) {
    throw new Error(
      `FATAL_DUMMY_DB_GUARD: ${envLabel} wajib menyertakan host, username, dan nama database.`
    );
  }

  const lowerDb = databaseName.toLowerCase();
  if (FORBIDDEN_DATABASE_NAMES.has(lowerDb)) {
    throw new Error(
      `FATAL_DUMMY_DB_GUARD: Target database '${databaseName}' DILARANG keras untuk ekosistem dummy.`
    );
  }

  const isLocalHost = LOCAL_HOSTS.has(host);
  const isValidDummyDb = databaseName === ALLOWED_DUMMY_DATABASE_NAME;
  const isValidLocalTestDb = isLocalHost && LOCAL_DUMMY_DB_REGEX.test(databaseName);
  const isValidIsolatedDevDb =
    options.allowIsolatedDev === true &&
    databaseName === ISOLATED_DEV_DATABASE_NAME &&
    (host.endsWith(".aivencloud.com") || isLocalHost);

  if (!isValidDummyDb && !isValidLocalTestDb && !isValidIsolatedDevDb) {
    throw new Error(
      `FATAL_DUMMY_DB_GUARD: Target database '${databaseName}' ditolak. Hanya '${ALLOWED_DUMMY_DATABASE_NAME}' yang diizinkan${options.allowIsolatedDev ? ` (atau '${ISOLATED_DEV_DATABASE_NAME}' dengan --allow-isolated-dev)` : ""}.`
    );
  }

  if (username.toLowerCase() === "postgres") {
    throw new Error(
      "FATAL_DUMMY_DB_GUARD: Koneksi menggunakan superuser 'postgres' ditolak oleh script operasional dummy. Gunakan role khusus dummy dengan hak akses minimum."
    );
  }

  const prodRef = options.referenceProdDatabaseUrl?.trim();
  if (prodRef) {
    if (areSameDatabaseCredentials(trimmed, prodRef) || sameServerAndUser(trimmed, prodRef)) {
      throw new Error(
        "FATAL_DUMMY_DB_GUARD: Kredensial atau akun PostgreSQL dummy tidak boleh sama dengan akun DATABASE_URL Production."
      );
    }
  }

  const requiredRole = resolveRequiredDummyRole(databaseName, {
    roleKind: options.roleKind,
    purpose: options.purpose,
    envVarName: options.envVarName,
  });
  if (requiredRole && username !== requiredRole) {
    throw new Error(
      `FATAL_DUMMY_DB_GUARD: Target '${ALLOWED_DUMMY_DATABASE_NAME}' mewajibkan role '${requiredRole}', bukan '${username}'.`
    );
  }
  if (
    databaseName === ALLOWED_DUMMY_DATABASE_NAME &&
    username !== DUMMY_MIGRATOR_ROLE &&
    username !== DUMMY_APP_ROLE
  ) {
    throw new Error(
      `FATAL_DUMMY_DB_GUARD: Role '${username}' tidak diizinkan mengakses '${ALLOWED_DUMMY_DATABASE_NAME}'.`
    );
  }

  const isMutating =
    options.purpose === "migrate" ||
    options.purpose === "seed" ||
    options.purpose === "reset";

  if (isMutating && !isLocalHost) {
    const confirmed = options.confirmTarget?.trim();
    if (confirmed !== databaseName) {
      throw new Error(
        `FATAL_DUMMY_DB_GUARD: Eksekusi '${options.purpose}' ke host non-lokal (${host}/${databaseName}) mewajibkan flag --confirm-target=${databaseName}.`
      );
    }
  }

  return {
    url: trimmed,
    host,
    port,
    databaseName,
    username,
    isLocalHost,
  };
}

export async function assertDummyDatabaseConnection(
  client: DummyQueryable,
  options: {
    expectedDatabaseName: string;
    roleKind?: DummyRoleKind;
    expectedRole?: string;
    allowIsolatedDev?: boolean;
    requireNonSuperuser?: boolean;
  }
): Promise<{ databaseName: string; dbUser: string; isSuperuser: boolean }> {
  const { rows } = await client.query(`
    SELECT
      current_database() AS db_name,
      current_user AS db_user,
      COALESCE(r.rolsuper, true) AS is_superuser
    FROM pg_roles r
    WHERE r.rolname = current_user
  `);

  const row = rows[0];
  if (!row) {
    throw new Error(
      "FATAL_DUMMY_DB_GUARD: Gagal memverifikasi identitas koneksi aktif dari pg_roles."
    );
  }

  const databaseName = String(row.db_name || "").trim();
  const dbUser = String(row.db_user || "").trim();
  const isSuperuser = Boolean(row.is_superuser);

  if (!databaseName || FORBIDDEN_DATABASE_NAMES.has(databaseName.toLowerCase())) {
    throw new Error(
      `FATAL_DUMMY_DB_GUARD: Koneksi aktif mengarah ke database terlarang '${databaseName || "unknown"}'.`
    );
  }

  if (databaseName !== options.expectedDatabaseName) {
    throw new Error(
      `FATAL_DUMMY_DB_GUARD: Nama database aktif '${databaseName}' tidak cocok dengan target yang diharapkan '${options.expectedDatabaseName}'.`
    );
  }

  if (
    databaseName !== ALLOWED_DUMMY_DATABASE_NAME &&
    !(options.allowIsolatedDev && databaseName === ISOLATED_DEV_DATABASE_NAME) &&
    !LOCAL_DUMMY_DB_REGEX.test(databaseName)
  ) {
    throw new Error(
      `FATAL_DUMMY_DB_GUARD: Database aktif '${databaseName}' bukan database dummy yang valid.`
    );
  }

  if (options.requireNonSuperuser !== false && isSuperuser) {
    throw new Error(
      `FATAL_DUMMY_DB_GUARD: Role '${dbUser}' berstatus SUPERUSER. Eksekusi dummy mewajibkan role non-superuser.`
    );
  }

  const requiredRole = resolveRequiredDummyRole(databaseName, {
    roleKind: options.roleKind,
    expectedRole: options.expectedRole,
  });
  if (requiredRole && dbUser !== requiredRole) {
    throw new Error(
      `FATAL_DUMMY_DB_GUARD: Role koneksi aktif pada '${databaseName}' adalah '${dbUser}', sedangkan operasi ini mewajibkan '${requiredRole}'.`
    );
  }
  if (
    databaseName === ALLOWED_DUMMY_DATABASE_NAME &&
    dbUser !== DUMMY_MIGRATOR_ROLE &&
    dbUser !== DUMMY_APP_ROLE
  ) {
    throw new Error(
      `FATAL_DUMMY_DB_GUARD: Role koneksi aktif '${dbUser}' tidak diizinkan pada database '${databaseName}'.`
    );
  }

  return { databaseName, dbUser, isSuperuser };
}

export function buildDummyPoolConfig(
  validatedUrl: string,
  env: NodeJS.ProcessEnv = process.env
): PoolConfig {
  const connectionString = validatedUrl.replace(/\?sslmode=[^&]+/, "");
  const parsed = new URL(validatedUrl);
  const urlSslMode = parsed.searchParams.get("sslmode")?.trim().toLowerCase();
  const envSslMode = env.DATABASE_SSL_MODE?.trim().toLowerCase();
  const isLocal = LOCAL_HOSTS.has(parsed.hostname.toLowerCase());
  const sslMode = urlSslMode || envSslMode || (isLocal ? "disable" : "require");
  const caBase64 = env.DATABASE_SSL_CA_BASE64?.trim();

  let ssl: PoolConfig["ssl"] = { rejectUnauthorized: false };
  if (sslMode === "disable") {
    ssl = false;
  } else if (sslMode === "verify-full" && caBase64) {
    ssl = {
      rejectUnauthorized: true,
      ca: Buffer.from(caBase64, "base64").toString("utf8"),
    };
  }

  return {
    connectionString,
    ssl,
    max: 2,
    connectionTimeoutMillis: 10000,
  };
}

export interface DummyCommonFlags {
  confirmTarget: string | null;
  allowIsolatedDev: boolean;
  help: boolean;
  restArgs: string[];
}

export function parseDummyCommonFlags(argv: readonly string[]): DummyCommonFlags {
  let confirmTarget: string | null = null;
  let allowIsolatedDev = false;
  let help = false;
  const restArgs: string[] = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--allow-isolated-dev") {
      allowIsolatedDev = true;
    } else if (arg === "--help" || arg === "-h") {
      help = true;
    } else if (arg.startsWith("--confirm-target=")) {
      confirmTarget = arg.slice("--confirm-target=".length).trim() || null;
    } else if (arg === "--confirm-target") {
      const next = argv[i + 1];
      if (!next || next.startsWith("-")) {
        throw new Error("Opsi --confirm-target memerlukan nama database (misal: siaga_dummy).");
      }
      confirmTarget = next.trim();
      i++;
    } else {
      restArgs.push(arg);
    }
  }

  return { confirmTarget, allowIsolatedDev, help, restArgs };
}

