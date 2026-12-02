import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import bcrypt from "bcryptjs";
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
import {
  DummyMasterFixture,
  loadDummyMasterFixture,
} from "../../lib/dummy/dummy-master-fixture";

const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const LOWER = "abcdefghijkmnopqrstuvwxyz";
const DIGITS = "23456789";
const SYMBOLS = "!@#$%^&*_-+=";
const ALL_CHARS = `${UPPER}${LOWER}${DIGITS}${SYMBOLS}`;

export interface GeneratedDummyCredential {
  id: string;
  username: string;
  email: string;
  businessRole: string;
  scope: string;
  branch: string | null;
  password: string;
}

export interface SeedDummyOptions {
  expectedDatabaseName: string;
  allowIsolatedDev?: boolean;
  rotatePasswords?: boolean;
  bcryptRounds?: number;
  existingCredentials?: readonly GeneratedDummyCredential[];
}

export interface SeedDummyResult {
  databaseName: string;
  dbUser: string;
  branchesUpserted: number;
  storesUpserted: number;
  usersUpserted: number;
  rolePermissionsUpserted: number;
  passwordsGeneratedCount: number;
  credentials: GeneratedDummyCredential[];
}

export function generateStrongDummyPassword(length = 24): string {
  if (length < 16) {
    throw new Error("Panjang password dummy minimal 16 karakter.");
  }
  const required = [
    UPPER[crypto.randomInt(UPPER.length)],
    LOWER[crypto.randomInt(LOWER.length)],
    DIGITS[crypto.randomInt(DIGITS.length)],
    SYMBOLS[crypto.randomInt(SYMBOLS.length)],
  ];
  const chars = [...required];
  while (chars.length < length) {
    chars.push(ALL_CHARS[crypto.randomInt(ALL_CHARS.length)]);
  }
  // Fisher-Yates shuffle dengan sumber acak kriptografis
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join("");
}

export function validateCredentialsExportPath(
  rawPath: string,
  cwd: string = process.cwd()
): string {
  const resolved = path.resolve(cwd, rawPath);
  const rel = path.relative(cwd, resolved).replace(/\\/g, "/");
  const isUnderScratch = rel.startsWith("scratch/");
  const isCredentialsLocal = path.basename(resolved).endsWith(".credentials.local");

  if (!isUnderScratch && !isCredentialsLocal) {
    throw new Error(
      "FATAL_CREDENTIAL_EXPORT_GUARD: File output kredensial hanya boleh disimpan di 'scratch/' atau berakhiran '.credentials.local' agar terjamin berada di .gitignore."
    );
  }
  return resolved;
}

export function loadExistingDummyCredentials(
  filePath: string,
  fixture: DummyMasterFixture
): GeneratedDummyCredential[] {
  let raw: string;
  try {
    raw = fs.readFileSync(filePath, "utf8");
  } catch (error) {
    throw new Error(
      `INVALID_EXISTING_CREDENTIALS: Gagal membaca file kredensial '${filePath}': ${error instanceof Error ? error.message : String(error)}`
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(
      `INVALID_EXISTING_CREDENTIALS: File kredensial '${filePath}' bukan JSON yang valid.`
    );
  }

  const accountsRaw = (parsed as { accounts?: unknown })?.accounts;
  if (!Array.isArray(accountsRaw) || accountsRaw.length !== fixture.accounts.length) {
    throw new Error(
      `INVALID_EXISTING_CREDENTIALS: File kredensial '${filePath}' harus memuat tepat ${fixture.accounts.length} akun.`
    );
  }

  const byId = new Map<string, GeneratedDummyCredential>();
  const seenPasswords = new Set<string>();

  for (const item of accountsRaw) {
    const rec = item as Partial<GeneratedDummyCredential>;
    if (
      typeof rec.id !== "string" ||
      typeof rec.username !== "string" ||
      typeof rec.email !== "string" ||
      typeof rec.businessRole !== "string" ||
      typeof rec.scope !== "string" ||
      (rec.branch !== null && typeof rec.branch !== "string") ||
      typeof rec.password !== "string" ||
      rec.password.length < 16
    ) {
      throw new Error(
        `INVALID_EXISTING_CREDENTIALS: Struktur atau panjang password akun pada '${filePath}' tidak valid.`
      );
    }
    if (byId.has(rec.id)) {
      throw new Error(
        `INVALID_EXISTING_CREDENTIALS: Duplikasi id akun '${rec.id}' pada '${filePath}'.`
      );
    }
    if (seenPasswords.has(rec.password)) {
      throw new Error(
        `INVALID_EXISTING_CREDENTIALS: Duplikasi password pada '${filePath}'.`
      );
    }
    seenPasswords.add(rec.password);
    byId.set(rec.id, {
      id: rec.id,
      username: rec.username,
      email: rec.email,
      businessRole: rec.businessRole,
      scope: rec.scope,
      branch: rec.branch,
      password: rec.password,
    });
  }

  const ordered: GeneratedDummyCredential[] = [];
  for (const expected of fixture.accounts) {
    const found = byId.get(expected.id);
    if (
      !found ||
      found.username !== expected.username ||
      found.email !== expected.email ||
      found.businessRole !== expected.businessRole ||
      found.scope !== expected.scope ||
      found.branch !== expected.branch
    ) {
      throw new Error(
        `INVALID_EXISTING_CREDENTIALS: Akun '${expected.id}' pada '${filePath}' hilang atau tidak cocok dengan fixture master.`
      );
    }
    ordered.push(found);
  }

  return ordered;
}

async function detectSchemaCapabilities(client: DummyQueryable): Promise<{
  hasBranchCodeOnStores: boolean;
  hasBranchCodeOnUsers: boolean;
  hasMasterBranchesTable: boolean;
}> {
  const { rows } = await client.query(`
    SELECT
      EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'stores' AND column_name = 'branch_code'
      ) AS has_stores_branch_code,
      EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'branch_code'
      ) AS has_users_branch_code,
      to_regclass('public.sparta_master_branches') IS NOT NULL AS has_master_branches
  `);
  const row = rows[0] || {};
  return {
    hasBranchCodeOnStores: Boolean(row.has_stores_branch_code),
    hasBranchCodeOnUsers: Boolean(row.has_users_branch_code),
    hasMasterBranchesTable: Boolean(row.has_master_branches),
  };
}

export async function seedDummyMasterData(
  client: DummyQueryable,
  fixture: DummyMasterFixture,
  options: SeedDummyOptions
): Promise<SeedDummyResult> {
  const conn = await assertDummyDatabaseConnection(client, {
    expectedDatabaseName: options.expectedDatabaseName,
    roleKind: "migrator",
    allowIsolatedDev: options.allowIsolatedDev,
    requireNonSuperuser: true,
  });

  const rounds = options.bcryptRounds ?? 12;
  const rotatePasswords = Boolean(options.rotatePasswords);
  const credentials: GeneratedDummyCredential[] = [];
  const hashedPasswords = new Map<string, string>();
  const plainById = new Map<string, string>();

  if (!rotatePasswords && options.existingCredentials) {
    if (options.existingCredentials.length !== fixture.accounts.length) {
      throw new Error(
        `INVALID_EXISTING_CREDENTIALS: Jumlah kredensial existing (${options.existingCredentials.length}) tidak sama dengan ${fixture.accounts.length}.`
      );
    }
    const existingById = new Map(options.existingCredentials.map((c) => [c.id, c]));
    for (const account of fixture.accounts) {
      const existing = existingById.get(account.id);
      if (!existing || existing.password.length < 16) {
        throw new Error(
          `INVALID_EXISTING_CREDENTIALS: Kredensial untuk '${account.id}' hilang atau tidak valid.`
        );
      }
      plainById.set(account.id, existing.password);
    }
  } else {
    const issuedPasswords = new Set<string>();
    for (const account of fixture.accounts) {
      let plain = generateStrongDummyPassword(24);
      while (issuedPasswords.has(plain)) {
        plain = generateStrongDummyPassword(24);
      }
      issuedPasswords.add(plain);
      plainById.set(account.id, plain);
    }
  }

  for (const account of fixture.accounts) {
    const plain = plainById.get(account.id)!;
    const hash = await bcrypt.hash(plain, rounds);
    hashedPasswords.set(account.id, hash);
    credentials.push({
      id: account.id,
      username: account.username,
      email: account.email,
      businessRole: account.businessRole,
      scope: account.scope,
      branch: account.branch,
      password: plain,
    });
  }

  if (!rotatePasswords) {
    const { rows: existingUserRows } = await client.query(
      "SELECT id, password_hash FROM users WHERE password_hash IS NOT NULL"
    );
    for (const row of existingUserRows) {
      const userId = String(row.id || "");
      const existingHash = String(row.password_hash || "");
      const expectedPlain = plainById.get(userId);
      if (expectedPlain && existingHash) {
        const matches = await bcrypt.compare(expectedPlain, existingHash);
        if (!matches) {
          throw new Error(
            `SEED_DB_HASH_MISMATCH: Hash password existing di database untuk akun '${userId}' tidak cocok dengan kredensial seeding saat ini. Hentikan seeding dan gunakan --rotate-passwords secara eksplisit jika rotasi memang diinginkan.`
          );
        }
      }
    }
  }

  const schema = await detectSchemaCapabilities(client);
  let branchesUpserted = 0;

  await client.query("BEGIN");
  try {
    if (schema.hasMasterBranchesTable) {
      for (const branch of fixture.branches) {
        await client.query(
          `INSERT INTO sparta_master_branches (code, name, aliases, is_active, updated_at, synced_at)
           VALUES ($1, $2, $3::jsonb, TRUE, NOW(), NOW())
           ON CONFLICT (code) DO UPDATE SET
             name = EXCLUDED.name,
             aliases = EXCLUDED.aliases,
             is_active = TRUE,
             updated_at = NOW(),
             synced_at = NOW()`,
          [branch.code, branch.name, JSON.stringify(branch.aliases)]
        );
        branchesUpserted++;
      }
    }

    for (const store of fixture.stores) {
      if (schema.hasBranchCodeOnStores) {
        await client.query(
          `INSERT INTO stores (
             id, kode_toko, nama_toko, cabang, branch_code, alamat,
             latitude, longitude, fr_type, branch_emergency_contact,
             is_active, master_source, master_synced_at
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, TRUE, 'DUMMY_FIXTURE', NOW())
           ON CONFLICT (id) DO UPDATE SET
             kode_toko = EXCLUDED.kode_toko,
             nama_toko = EXCLUDED.nama_toko,
             cabang = EXCLUDED.cabang,
             branch_code = EXCLUDED.branch_code,
             alamat = EXCLUDED.alamat,
             latitude = EXCLUDED.latitude,
             longitude = EXCLUDED.longitude,
             fr_type = EXCLUDED.fr_type,
             branch_emergency_contact = EXCLUDED.branch_emergency_contact,
             is_active = TRUE,
             master_source = EXCLUDED.master_source,
             master_synced_at = NOW()`,
          [
            store.id,
            store.kodeToko,
            store.namaToko,
            store.cabang,
            store.branchCode,
            store.alamat,
            store.latitude,
            store.longitude,
            store.frType,
            store.branchEmergencyContact,
          ]
        );
      } else {
        await client.query(
          `INSERT INTO stores (
             id, kode_toko, nama_toko, cabang, alamat,
             latitude, longitude, fr_type, branch_emergency_contact
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           ON CONFLICT (id) DO UPDATE SET
             kode_toko = EXCLUDED.kode_toko,
             nama_toko = EXCLUDED.nama_toko,
             cabang = EXCLUDED.cabang,
             alamat = EXCLUDED.alamat,
             latitude = EXCLUDED.latitude,
             longitude = EXCLUDED.longitude,
             fr_type = EXCLUDED.fr_type,
             branch_emergency_contact = EXCLUDED.branch_emergency_contact`,
          [
            store.id,
            store.kodeToko,
            store.namaToko,
            store.cabang,
            store.alamat,
            store.latitude,
            store.longitude,
            store.frType,
            store.branchEmergencyContact,
          ]
        );
      }
    }

    for (const account of fixture.accounts) {
      const passwordHash = hashedPasswords.get(account.id)!;
      const passwordUpdateExpr = rotatePasswords
        ? "EXCLUDED.password_hash"
        : "COALESCE(users.password_hash, EXCLUDED.password_hash)";

      if (schema.hasBranchCodeOnUsers) {
        await client.query(
          `INSERT INTO users (
             id, external_user_id, nik, name, email,
             system_role, business_role, scope, branch, branch_code,
             status, source, password_hash
           ) VALUES ($1, NULL, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
           ON CONFLICT (id) DO UPDATE SET
             external_user_id = NULL,
             nik = EXCLUDED.nik,
             name = EXCLUDED.name,
             email = EXCLUDED.email,
             system_role = EXCLUDED.system_role,
             business_role = EXCLUDED.business_role,
             scope = EXCLUDED.scope,
             branch = EXCLUDED.branch,
             branch_code = EXCLUDED.branch_code,
             status = EXCLUDED.status,
             source = EXCLUDED.source,
             password_hash = ${passwordUpdateExpr},
             updated_at = NOW()`,
          [
            account.id,
            account.nik,
            account.name,
            account.email,
            account.systemRole,
            account.businessRole,
            account.scope,
            account.branch,
            account.branchCode,
            account.status,
            account.source,
            passwordHash,
          ]
        );
      } else {
        await client.query(
          `INSERT INTO users (
             id, external_user_id, nik, name, email,
             system_role, business_role, scope, branch,
             status, source, password_hash
           ) VALUES ($1, NULL, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
           ON CONFLICT (id) DO UPDATE SET
             external_user_id = NULL,
             nik = EXCLUDED.nik,
             name = EXCLUDED.name,
             email = EXCLUDED.email,
             system_role = EXCLUDED.system_role,
             business_role = EXCLUDED.business_role,
             scope = EXCLUDED.scope,
             branch = EXCLUDED.branch,
             status = EXCLUDED.status,
             source = EXCLUDED.source,
             password_hash = ${passwordUpdateExpr},
             updated_at = NOW()`,
          [
            account.id,
            account.nik,
            account.name,
            account.email,
            account.systemRole,
            account.businessRole,
            account.scope,
            account.branch,
            account.status,
            account.source,
            passwordHash,
          ]
        );
      }
    }

    for (const perm of fixture.rolePermissions) {
      await client.query(
        `INSERT INTO role_permissions (id, business_role, permission_key, effect, updated_at)
         VALUES ($1, $2, $3, $4, NOW())
         ON CONFLICT (business_role, permission_key) DO UPDATE SET
           effect = EXCLUDED.effect,
           updated_at = NOW()`,
        [perm.id, perm.businessRole, perm.permissionKey, perm.effect]
      );
    }

    await client.query(
      `INSERT INTO system_settings (key, value, updated_at, updated_by)
       VALUES ('testing_mode', '{"enabled": false}'::jsonb, NOW(), 'DUMMY_SEED')
       ON CONFLICT (key) DO NOTHING`
    );

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }

  return {
    databaseName: conn.databaseName,
    dbUser: conn.dbUser,
    branchesUpserted,
    storesUpserted: fixture.stores.length,
    usersUpserted: fixture.accounts.length,
    rolePermissionsUpserted: fixture.rolePermissions.length,
    passwordsGeneratedCount: credentials.length,
    credentials,
  };
}

async function main() {
  const flags = parseDummyCommonFlags(process.argv.slice(2));
  let isDryRun = false;
  let rotatePasswords = false;
  let credentialsOut: string | null = null;

  for (let i = 0; i < flags.restArgs.length; i++) {
    const arg = flags.restArgs[i];
    if (arg === "--dry-run") {
      isDryRun = true;
    } else if (arg === "--rotate-passwords") {
      rotatePasswords = true;
    } else if (arg.startsWith("--credentials-out=")) {
      credentialsOut = arg.slice("--credentials-out=".length).trim() || null;
    } else if (arg === "--credentials-out") {
      const next = flags.restArgs[i + 1];
      if (!next || next.startsWith("-")) {
        throw new Error("Opsi --credentials-out memerlukan path tujuan.");
      }
      credentialsOut = next.trim();
      i++;
    } else {
      throw new Error(`Opsi tidak dikenal: '${arg}'.`);
    }
  }

  if (flags.help) {
    console.log(`
SPARTA SIAGA — Dummy Master Data Seeder (Idempotent)

Usage:
  tsx scripts/dummy/seed-dummy.ts [options]

Options:
  --dry-run                     Validasi fixture tanpa koneksi database
  --confirm-target=siaga_dummy  Wajib saat target bukan localhost
  --allow-isolated-dev          Izinkan uji ke Aiven sparta_siaga_isolated
  --rotate-passwords            Regenerasi dan timpa password_hash seluruh 57 akun
  --credentials-out=<path>      Simpan kredensial hasil generate ke file gitignored (scratch/ atau *.credentials.local)
`);
    return;
  }

  const fixture = loadDummyMasterFixture();
  if (isDryRun) {
    console.log(
      `[DummySeed] Dry-run OK: ${fixture.branches.length} cabang, ` +
        `${fixture.stores.length} toko, ${fixture.accounts.length} akun, ` +
        `${fixture.rolePermissions.length} role permissions siap di-seed.`
    );
    return;
  }

  const resolvedOutPath = credentialsOut
    ? validateCredentialsExportPath(credentialsOut)
    : null;
  const credentialsExistOnDisk = resolvedOutPath ? fs.existsSync(resolvedOutPath) : false;
  const existingCredentials =
    resolvedOutPath && credentialsExistOnDisk && !rotatePasswords
      ? loadExistingDummyCredentials(resolvedOutPath, fixture)
      : undefined;

  const { referenceProdDatabaseUrl } = loadDummyEnvFileOnly();
  const validated = validateDummyDatabaseUrl(process.env[DUMMY_MIGRATOR_ENV_VAR], {
    purpose: "seed",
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
    const result = await seedDummyMasterData(client, fixture, {
      expectedDatabaseName,
      allowIsolatedDev: flags.allowIsolatedDev,
      rotatePasswords,
      existingCredentials,
    });

    if (resolvedOutPath && (!credentialsExistOnDisk || rotatePasswords)) {
      fs.mkdirSync(path.dirname(resolvedOutPath), { recursive: true });
      fs.writeFileSync(
        resolvedOutPath,
        JSON.stringify(
          {
            generatedAt: new Date().toISOString(),
            databaseName: result.databaseName,
            note: "Simpan file ini secara aman dan JANGAN pernah commit ke git.",
            accounts: result.credentials,
          },
          null,
          2
        ),
        { encoding: "utf8", mode: 0o600 }
      );
      console.log(`[DummySeed] Kredensial disimpan ke file terisolasi: ${resolvedOutPath}`);
    } else if (resolvedOutPath && existingCredentials) {
      console.log(`[DummySeed] Kredensial existing dipakai ulang tanpa ditimpa: ${resolvedOutPath}`);
    }

    console.log(
      `[DummySeed] Seeding idempotent selesai pada '${result.databaseName}' (${result.dbUser}): ` +
        `stores=${result.storesUpserted}, users=${result.usersUpserted}, ` +
        `role_permissions=${result.rolePermissionsUpserted}.`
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
    console.error("[DummySeed] Gagal:", error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
