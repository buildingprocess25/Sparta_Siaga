import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import bcrypt from "bcryptjs";
import { loadMigrationFiles } from "../migrate-production.mjs";
import {
  DUMMY_BRANCH_ORDER,
  DUMMY_BRANCH_ROLES,
  DummyMasterFixture,
  EXPECTED_DUMMY_BRANCH_COUNTS,
  loadDummyMasterFixture,
} from "../../lib/dummy/dummy-master-fixture";
import {
  EXPECTED_BUNDLE_DATABASE,
  EXPECTED_BUNDLE_ROLE,
  MigrationFileEntry,
  selectEligibleDummyMigrations,
} from "./generate-migration-bundle";
import {
  GeneratedDummyCredential,
  generateStrongDummyPassword,
  loadExistingDummyCredentials,
  validateCredentialsExportPath,
} from "./seed-dummy";
import { validateDummyFixtureOffline } from "./validate-dummy";

export const DEFAULT_SEED_BUNDLE_PATH = path.join(
  process.cwd(),
  "database",
  "dummy",
  "bundles",
  "siaga_dummy_seed.sql"
);

export const DEFAULT_CREDENTIALS_OUTPUT_PATH = path.join(
  process.cwd(),
  "scratch",
  "siaga-dummy-accounts.credentials.local"
);

export const SEED_ADVISORY_LOCK_ID = 7421840;
export const BCRYPT_HASH_REGEX = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;

export interface SeedBundleGenerationResult {
  credentials: GeneratedDummyCredential[];
  hashesByUserId: Map<string, string>;
}

export interface SeedBundleValidationReport {
  branchesCount: number;
  storesCount: number;
  accountsCount: number;
  rolePermissionsCount: number;
  distinctBcryptHashesCount: number;
  eligibleMigrationsCheckedCount: number;
  bundleSha256: string;
  checks: string[];
}

function sqlString(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

function sqlNullableString(value: string | null): string {
  return value === null ? "NULL" : sqlString(value);
}

export async function generateDummyCredentialsWithHashes(
  fixture: DummyMasterFixture,
  options?: { bcryptRounds?: number }
): Promise<SeedBundleGenerationResult> {
  const rounds = options?.bcryptRounds ?? 12;
  const issuedPlain = new Set<string>();
  const issuedHashes = new Set<string>();
  const credentials: GeneratedDummyCredential[] = [];
  const hashesByUserId = new Map<string, string>();

  for (const account of fixture.accounts) {
    let plain = generateStrongDummyPassword(24);
    while (issuedPlain.has(plain)) {
      plain = generateStrongDummyPassword(24);
    }
    issuedPlain.add(plain);

    const hash = await bcrypt.hash(plain, rounds);
    if (!BCRYPT_HASH_REGEX.test(hash)) {
      throw new Error(`Hash bcrypt tidak valid untuk akun '${account.id}'.`);
    }
    if (issuedHashes.has(hash)) {
      throw new Error(`Duplikasi hash bcrypt terdeteksi untuk akun '${account.id}'.`);
    }
    issuedHashes.add(hash);

    hashesByUserId.set(account.id, hash);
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

  return { credentials, hashesByUserId };
}

function buildPreSeedGuardBlock(
  eligibleMigrations: readonly MigrationFileEntry[]
): string {
  const expectedMigrationRows = eligibleMigrations
    .map((m) => `      (${sqlString(m.name)}, ${sqlString(m.checksum)})`)
    .join(",\n");

  return [
    "-- 1. Pengaman Wajib Database, Role, Non-Superuser, Kelengkapan 17 Migration, & Advisory Lock",
    "DO $sparta_seed_guard$",
    "DECLARE",
    "  v_is_super BOOLEAN;",
    "  v_applied_count INTEGER;",
    "  v_missing_or_drift INTEGER;",
    "BEGIN",
    `  IF current_database() <> ${sqlString(EXPECTED_BUNDLE_DATABASE)} THEN`,
    `    RAISE EXCEPTION 'ABORT_DUMMY_SEED: Database aktif harus ${EXPECTED_BUNDLE_DATABASE}, bukan %', current_database();`,
    "  END IF;",
    "",
    `  IF current_user <> ${sqlString(EXPECTED_BUNDLE_ROLE)} THEN`,
    `    RAISE EXCEPTION 'ABORT_DUMMY_SEED: Role aktif harus ${EXPECTED_BUNDLE_ROLE}, bukan %', current_user;`,
    "  END IF;",
    "",
    "  SELECT r.rolsuper INTO v_is_super",
    "  FROM pg_roles r",
    "  WHERE r.rolname = current_user;",
    "",
    "  IF COALESCE(v_is_super, TRUE) THEN",
    "    RAISE EXCEPTION 'ABORT_DUMMY_SEED: Eksekusi menggunakan superuser dilarang.';",
    "  END IF;",
    "",
    "  IF to_regclass('public.sparta_schema_migrations') IS NULL THEN",
    "    RAISE EXCEPTION 'ABORT_DUMMY_SEED: Tabel public.sparta_schema_migrations tidak ditemukan. Jalankan migration 001..017 terlebih dahulu.';",
    "  END IF;",
    "",
    "  SELECT COUNT(*)::int INTO v_applied_count",
    "  FROM public.sparta_schema_migrations;",
    "",
    `  IF v_applied_count <> ${eligibleMigrations.length} THEN`,
    `    RAISE EXCEPTION 'ABORT_DUMMY_SEED: Jumlah migration terpasang harus tepat ${eligibleMigrations.length}, ditemukan %', v_applied_count;`,
    "  END IF;",
    "",
    "  SELECT COUNT(*)::int INTO v_missing_or_drift",
    "  FROM (",
    "    VALUES",
    expectedMigrationRows,
    "  ) AS expected(name, checksum)",
    "  LEFT JOIN public.sparta_schema_migrations actual",
    "    ON actual.name = expected.name",
    "  WHERE actual.name IS NULL OR actual.checksum <> expected.checksum;",
    "",
    "  IF v_missing_or_drift > 0 THEN",
    "    RAISE EXCEPTION 'ABORT_DUMMY_SEED: Ditemukan % migration belum terpasang atau checksum tidak sesuai pada sparta_schema_migrations.', v_missing_or_drift;",
    "  END IF;",
    "",
    `  PERFORM pg_advisory_xact_lock(${SEED_ADVISORY_LOCK_ID});`,
    "END",
    "$sparta_seed_guard$;",
  ].join("\n");
}

function buildPostSeedValidationBlock(fixture: DummyMasterFixture): string {
  const branchCountValues = DUMMY_BRANCH_ORDER.map(
    (code) => `      (${sqlString(code)}, ${EXPECTED_DUMMY_BRANCH_COUNTS[code]})`
  ).join(",\n");

  const branchRoleCheckValues = DUMMY_BRANCH_ROLES.map(
    (r) => `      (${sqlString(r.key)})`
  ).join(",\n");

  const expectedPermValues = fixture.rolePermissions
    .map(
      (p) =>
        `      (${sqlString(p.businessRole)}, ${sqlString(p.permissionKey)}, ${sqlString(p.effect)})`
    )
    .join(",\n");

  return [
    "-- 6. Validasi Integritas Master Data Sebelum COMMIT (Rollback Otomatis Jika Tidak Sesuai)",
    "DO $sparta_seed_validate$",
    "DECLARE",
    "  v_store_total INTEGER;",
    "  v_store_distinct_codes INTEGER;",
    "  v_store_distinct_branches INTEGER;",
    "  v_branch_mismatch INTEGER;",
    "  v_user_total INTEGER;",
    "  v_user_distinct_nik INTEGER;",
    "  v_user_distinct_email INTEGER;",
    "  v_user_distinct_hashes INTEGER;",
    "  v_invalid_users INTEGER;",
    "  v_branch_role_mismatch INTEGER;",
    "  v_ho_admin_count INTEGER;",
    "  v_perm_mismatch INTEGER;",
    "BEGIN",
    "  SELECT COUNT(*)::int, COUNT(DISTINCT kode_toko)::int, COUNT(DISTINCT cabang)::int",
    "  INTO v_store_total, v_store_distinct_codes, v_store_distinct_branches",
    "  FROM public.stores;",
    "",
    `  IF v_store_total <> ${fixture.stores.length} OR v_store_distinct_codes <> ${fixture.stores.length} OR v_store_distinct_branches <> ${fixture.branches.length} THEN`,
    "    RAISE EXCEPTION 'ABORT_DUMMY_SEED_VALIDATION: Komposisi stores tidak valid (total=%, distinct_codes=%, distinct_branches=%).', v_store_total, v_store_distinct_codes, v_store_distinct_branches;",
    "  END IF;",
    "",
    "  IF EXISTS (",
    "    SELECT 1 FROM public.stores",
    "    WHERE kode_toko !~ '^DMY0(0[1-9]|[12][0-9]|30)$'",
    "       OR latitude IS NULL OR longitude IS NULL",
    "  ) THEN",
    "    RAISE EXCEPTION 'ABORT_DUMMY_SEED_VALIDATION: Ditemukan kode_toko di luar DMY001..DMY030 atau koordinat NULL.';",
    "  END IF;",
    "",
    "  SELECT COUNT(*)::int INTO v_branch_mismatch",
    "  FROM (",
    "    VALUES",
    branchCountValues,
    "  ) AS expected(cabang, expected_count)",
    "  LEFT JOIN (",
    "    SELECT cabang, COUNT(*)::int AS actual_count",
    "    FROM public.stores",
    "    GROUP BY cabang",
    "  ) actual ON actual.cabang = expected.cabang",
    "  WHERE COALESCE(actual.actual_count, -1) <> expected.expected_count;",
    "",
    "  IF v_branch_mismatch > 0 THEN",
    "    RAISE EXCEPTION 'ABORT_DUMMY_SEED_VALIDATION: Distribusi jumlah toko per cabang tidak sesuai (% mismatch).', v_branch_mismatch;",
    "  END IF;",
    "",
    "  SELECT",
    "    COUNT(*)::int,",
    "    COUNT(DISTINCT nik)::int,",
    "    COUNT(DISTINCT LOWER(email))::int,",
    "    COUNT(DISTINCT password_hash)::int",
    "  INTO v_user_total, v_user_distinct_nik, v_user_distinct_email, v_user_distinct_hashes",
    "  FROM public.users;",
    "",
    `  IF v_user_total <> ${fixture.accounts.length} OR v_user_distinct_nik <> ${fixture.accounts.length} OR v_user_distinct_email <> ${fixture.accounts.length} OR v_user_distinct_hashes <> ${fixture.accounts.length} THEN`,
    "    RAISE EXCEPTION 'ABORT_DUMMY_SEED_VALIDATION: Jumlah users/nik/email/password_hash unik tidak tepat 57 (total=%, nik=%, email=%, hashes=%).', v_user_total, v_user_distinct_nik, v_user_distinct_email, v_user_distinct_hashes;",
    "  END IF;",
    "",
    "  SELECT COUNT(*)::int INTO v_invalid_users",
    "  FROM public.users",
    "  WHERE system_role = 'ADMIN'",
    "     OR external_user_id IS NOT NULL",
    "     OR status <> 'ACTIVE'",
    "     OR source <> 'LOCAL'",
    "     OR password_hash IS NULL",
    "     OR password_hash !~ '^\\$2[aby]\\$[0-9]{2}\\$[./A-Za-z0-9]{53}$';",
    "",
    "  IF v_invalid_users > 0 THEN",
    "    RAISE EXCEPTION 'ABORT_DUMMY_SEED_VALIDATION: Ditemukan % akun melanggar ketentuan (ADMIN/external_user_id/non-ACTIVE/non-LOCAL/hash invalid).', v_invalid_users;",
    "  END IF;",
    "",
    "  SELECT COUNT(*)::int INTO v_branch_role_mismatch",
    "  FROM (",
    "    SELECT b.cabang, r.business_role",
    "    FROM (VALUES",
    DUMMY_BRANCH_ORDER.map((c) => `      (${sqlString(c)})`).join(",\n"),
    "    ) AS b(cabang)",
    "    CROSS JOIN (VALUES",
    branchRoleCheckValues,
    "    ) AS r(business_role)",
    "  ) AS expected",
    "  LEFT JOIN public.users u",
    "    ON u.scope = 'BRANCH'",
    "   AND u.branch = expected.cabang",
    "   AND u.business_role = expected.business_role",
    "  WHERE u.id IS NULL;",
    "",
    "  IF v_branch_role_mismatch > 0 THEN",
    "    RAISE EXCEPTION 'ABORT_DUMMY_SEED_VALIDATION: Komposisi 56 akun cabang (8 cabang x 7 role) belum lengkap (% hilang).', v_branch_role_mismatch;",
    "  END IF;",
    "",
    "  SELECT COUNT(*)::int INTO v_ho_admin_count",
    "  FROM public.users",
    "  WHERE id = 'usr_dummy_ho_admin'",
    "    AND nik = 'dummy.ho.admin'",
    "    AND system_role = 'USER'",
    "    AND business_role = 'admin'",
    "    AND scope = 'HO'",
    "    AND branch IS NULL;",
    "",
    "  IF v_ho_admin_count <> 1 THEN",
    "    RAISE EXCEPTION 'ABORT_DUMMY_SEED_VALIDATION: Akun HO Admin (dummy.ho.admin) tidak valid (count=%).', v_ho_admin_count;",
    "  END IF;",
    "",
    "  SELECT COUNT(*)::int INTO v_perm_mismatch",
    "  FROM (",
    "    VALUES",
    expectedPermValues,
    "  ) AS expected(business_role, permission_key, effect)",
    "  LEFT JOIN public.role_permissions rp",
    "    ON rp.business_role = expected.business_role",
    "   AND rp.permission_key = expected.permission_key",
    "  WHERE rp.id IS NULL OR rp.effect <> expected.effect;",
    "",
    "  IF v_perm_mismatch > 0 THEN",
    "    RAISE EXCEPTION 'ABORT_DUMMY_SEED_VALIDATION: Ditemukan % role_permissions tidak sesuai matriks.', v_perm_mismatch;",
    "  END IF;",
    "END",
    "$sparta_seed_validate$;",
  ].join("\n");
}

export function extractUserHashesFromSeedSql(seedSql: string): Map<string, string> {
  const usersInsertMatch = seedSql.match(
    /INSERT INTO public\.users[\s\S]*?VALUES\s*([\s\S]*?)ON CONFLICT \(id\) DO UPDATE SET/
  );
  if (!usersInsertMatch) {
    throw new Error("Blok INSERT INTO public.users tidak ditemukan pada SQL seed bundle.");
  }
  const rowsBlock = usersInsertMatch[1];
  const rowRegex =
    /\(\s*'([^']+)'\s*,[\s\S]*?,\s*'(\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53})'\s*\)/g;
  const map = new Map<string, string>();
  let match: RegExpExecArray | null;
  while ((match = rowRegex.exec(rowsBlock)) !== null) {
    map.set(match[1], match[2]);
  }
  return map;
}

export async function verifyCredentialsMatchSeedSql(
  credentials: readonly GeneratedDummyCredential[],
  seedSql: string
): Promise<{ verifiedCount: number; hashesByUserId: Map<string, string> }> {
  const hashesByUserId = extractUserHashesFromSeedSql(seedSql);
  if (hashesByUserId.size !== credentials.length) {
    throw new Error(
      `CREDENTIALS_SQL_HASH_MISMATCH: Jumlah hash akun di SQL (${hashesByUserId.size}) tidak cocok dengan jumlah kredensial (${credentials.length}).`
    );
  }
  for (const cred of credentials) {
    const hash = hashesByUserId.get(cred.id);
    if (!hash || !(await bcrypt.compare(cred.password, hash))) {
      throw new Error(
        `CREDENTIALS_SQL_HASH_MISMATCH: Password lokal untuk akun '${cred.id}' tidak cocok dengan hash bcrypt di SQL seed bundle.`
      );
    }
  }
  return { verifiedCount: credentials.length, hashesByUserId };
}

function buildExistingDbHashGuardBlock(
  fixture: DummyMasterFixture,
  hashesByUserId: ReadonlyMap<string, string>
): string {
  const expectedHashValues = fixture.accounts
    .map((u) => `      (${sqlString(u.id)}, ${sqlString(hashesByUserId.get(u.id)!)})`)
    .join(",\n");

  return [
    "-- 3A. Pengaman Hash Existing Database (Mode Non-Rotasi: Hentikan Jika Hash DB Tidak Cocok)",
    "DO $sparta_seed_hash_guard$",
    "DECLARE",
    "  v_mismatch_count INTEGER;",
    "BEGIN",
    "  SELECT COUNT(*)::int INTO v_mismatch_count",
    "  FROM (",
    "    VALUES",
    expectedHashValues,
    "  ) AS expected(id, expected_hash)",
    "  JOIN public.users u ON u.id = expected.id",
    "  WHERE u.password_hash IS NOT NULL",
    "    AND u.password_hash <> expected.expected_hash;",
    "",
    "  IF v_mismatch_count > 0 THEN",
    "    RAISE EXCEPTION 'ABORT_DUMMY_SEED_HASH_MISMATCH: Ditemukan % akun di database dengan password_hash yang berbeda dari bundle SQL. Hentikan seeding dan gunakan regenerasi --rotate-passwords secara eksplisit bila rotasi memang diinginkan.', v_mismatch_count;",
    "  END IF;",
    "END",
    "$sparta_seed_hash_guard$;",
  ].join("\n");
}

export function buildDummySeedBundleSql(
  fixture: DummyMasterFixture,
  hashesByUserId: ReadonlyMap<string, string>,
  eligibleMigrations: readonly MigrationFileEntry[],
  options?: { rotatePasswords?: boolean }
): string {
  const rotatePasswords = Boolean(options?.rotatePasswords);

  if (eligibleMigrations.length !== 18) {
    throw new Error(
      `Diharapkan tepat 18 migration eligible (001..017 dan 022), ditemukan ${eligibleMigrations.length}.`
    );
  }

  for (const account of fixture.accounts) {
    const hash = hashesByUserId.get(account.id);
    if (!hash || !BCRYPT_HASH_REGEX.test(hash)) {
      throw new Error(
        `Hash bcrypt untuk akun '${account.id}' hilang atau tidak valid.`
      );
    }
  }

  const storeValueRows = fixture.stores
    .map(
      (s) =>
        `  (${sqlString(s.id)}, ${sqlString(s.kodeToko)}, ${sqlString(s.namaToko)}, ${sqlString(s.cabang)}, ${sqlString(s.alamat)}, ${s.latitudeText}, ${s.longitudeText}, ${sqlString(s.frType)}, ${sqlString(s.branchEmergencyContact)})`
    )
    .join(",\n");

  const userValueRows = fixture.accounts
    .map((u) => {
      const hash = hashesByUserId.get(u.id)!;
      return `  (${sqlString(u.id)}, NULL, ${sqlString(u.nik)}, ${sqlString(u.name)}, ${sqlString(u.email)}, ${sqlString(u.systemRole)}, ${sqlString(u.businessRole)}, ${sqlString(u.scope)}, ${sqlNullableString(u.branch)}, ${sqlString(u.status)}, ${sqlString(u.source)}, ${sqlString(hash)})`;
    })
    .join(",\n");

  const permissionValueRows = fixture.rolePermissions
    .map(
      (p) =>
        `  (${sqlString(p.id)}, ${sqlString(p.businessRole)}, ${sqlString(p.permissionKey)}, ${sqlString(p.effect)}, NOW())`
    )
    .join(",\n");

  const passwordUpdateExpr = rotatePasswords
    ? "EXCLUDED.password_hash"
    : "COALESCE(public.users.password_hash, EXCLUDED.password_hash)";

  const lines: string[] = [
    "-- ============================================================================",
    "-- SPARTA SIAGA — Offline SQL Seeding Bundle untuk Database `siaga_dummy`",
    "-- Dihasilkan secara deterministik dari single-source-of-truth fixture dummy.",
    "--",
    `-- Target Database Wajib : ${EXPECTED_BUNDLE_DATABASE}`,
    `-- Target Role Eksekusi  : ${EXPECTED_BUNDLE_ROLE} (otomatis via SET LOCAL ROLE)`,
    `-- Target Data Master    : ${fixture.branches.length} cabang | ${fixture.stores.length} toko (DMY001-DMY030) | ${fixture.accounts.length} akun | ${fixture.rolePermissions.length} role_permissions`,
    `-- Kebijakan Password    : ${rotatePasswords ? "ROTATE (timpa hash existing)" : "IDEMPOTENT (pertahankan password_hash existing jika sudah ada)"}`,
    "--",
    "-- Cara Eksekusi:",
    "--   * Beekeeper Studio : Hubungkan ke database `siaga_dummy` (koneksi administrator atau siaga_dummy_migrator),",
    "--                        buka/salin seluruh isi file ini, lalu jalankan sekaligus (Run All).",
    "--   * psql (Dokploy)   : psql -h 127.0.0.1 -U siaga_dummy_migrator -d siaga_dummy -v ON_ERROR_STOP=1 -f database/dummy/bundles/siaga_dummy_seed.sql",
    "-- ============================================================================",
    "",
    "BEGIN;",
    "",
    `SET LOCAL ROLE ${EXPECTED_BUNDLE_ROLE};`,
    "",
    buildPreSeedGuardBlock(eligibleMigrations),
    "",
    "-- 2. Seeding Idempotent 30 Toko Dummy (DMY001-DMY030 pada 8 Cabang Kanonik)",
    "INSERT INTO public.stores (",
    "  id, kode_toko, nama_toko, cabang, alamat, latitude, longitude, fr_type, branch_emergency_contact",
    ") VALUES",
    `${storeValueRows}`,
    "ON CONFLICT (id) DO UPDATE SET",
    "  kode_toko = EXCLUDED.kode_toko,",
    "  nama_toko = EXCLUDED.nama_toko,",
    "  cabang = EXCLUDED.cabang,",
    "  alamat = EXCLUDED.alamat,",
    "  latitude = EXCLUDED.latitude,",
    "  longitude = EXCLUDED.longitude,",
    "  fr_type = EXCLUDED.fr_type,",
    "  branch_emergency_contact = EXCLUDED.branch_emergency_contact;",
    "",
  ];

  if (!rotatePasswords) {
    lines.push(buildExistingDbHashGuardBlock(fixture, hashesByUserId), "");
  }

  lines.push(
    "-- 3. Seeding Idempotent 57 Akun Dummy (56 Akun Cabang + 1 HO Admin Bukan System Admin)",
    "INSERT INTO public.users (",
    "  id, external_user_id, nik, name, email, system_role, business_role, scope, branch, status, source, password_hash",
    ") VALUES",
    `${userValueRows}`,
    "ON CONFLICT (id) DO UPDATE SET",
    "  external_user_id = NULL,",
    "  nik = EXCLUDED.nik,",
    "  name = EXCLUDED.name,",
    "  email = EXCLUDED.email,",
    "  system_role = EXCLUDED.system_role,",
    "  business_role = EXCLUDED.business_role,",
    "  scope = EXCLUDED.scope,",
    "  branch = EXCLUDED.branch,",
    "  status = EXCLUDED.status,",
    "  source = EXCLUDED.source,",
    `  password_hash = ${passwordUpdateExpr},`,
    "  updated_at = NOW();",
    "",
    "-- 4. Seeding Idempotent 50 Role Permissions untuk 8 Role Aktif",
    "INSERT INTO public.role_permissions (",
    "  id, business_role, permission_key, effect, updated_at",
    ") VALUES",
    `${permissionValueRows}`,
    "ON CONFLICT (business_role, permission_key) DO UPDATE SET",
    "  effect = EXCLUDED.effect,",
    "  updated_at = NOW();",
    "",
    "-- 5. Pastikan Konfigurasi Default testing_mode Tersedia (Tanpa Menimpa Jika Sudah Ada)",
    "INSERT INTO public.system_settings (key, value, updated_at, updated_by)",
    "VALUES ('testing_mode', '{\"enabled\": false}'::jsonb, NOW(), 'DUMMY_SEED')",
    "ON CONFLICT (key) DO NOTHING;",
    "",
    buildPostSeedValidationBlock(fixture),
    "",
    "COMMIT;",
    ""
  );

  return lines.join("\n");
}

function stripSqlCommentsAndQuotedLiterals(sql: string): string {
  return sql
    .replace(/--[^\r\n]*/g, " ")
    .replace(/\$([A-Za-z_][A-Za-z0-9_]*)?\$[\s\S]*?\$\1\$/g, " ")
    .replace(/'(?:[^']|'')*'/g, " '' ");
}

export function validateSeedBundleSqlOffline(
  bundleSql: string,
  fixture: DummyMasterFixture,
  eligibleMigrations: readonly MigrationFileEntry[]
): SeedBundleValidationReport {
  const checks: string[] = [];

  const nonCommentLines = bundleSql
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("--"));

  if (nonCommentLines[0] !== "BEGIN;") {
    throw new Error("SQL seed bundle wajib dimulai dengan 'BEGIN;'.");
  }
  if (nonCommentLines[1] !== `SET LOCAL ROLE ${EXPECTED_BUNDLE_ROLE};`) {
    throw new Error(
      `SQL seed bundle wajib menempatkan 'SET LOCAL ROLE ${EXPECTED_BUNDLE_ROLE};' langsung setelah 'BEGIN;'.`
    );
  }
  if (nonCommentLines[nonCommentLines.length - 1] !== "COMMIT;") {
    throw new Error("SQL seed bundle wajib diakhiri dengan 'COMMIT;'.");
  }
  checks.push("Transaksi tunggal BEGIN; -> SET LOCAL ROLE siaga_dummy_migrator; ... COMMIT; valid");

  for (const line of nonCommentLines) {
    if (line.startsWith("\\")) {
      throw new Error(
        `SQL seed bundle mengandung meta-command psql '${line}' yang tidak kompatibel dengan Beekeeper Studio.`
      );
    }
  }
  checks.push("Bebas meta-command psql (kompatibel langsung di Beekeeper Studio & psql)");

  const topLevelOnly = stripSqlCommentsAndQuotedLiterals(bundleSql);
  const forbiddenDestructiveRegex =
    /\b(DELETE|TRUNCATE|DROP|ALTER|GRANT|REVOKE|CREATE)\b/i;
  const forbiddenMatch = topLevelOnly.match(forbiddenDestructiveRegex);
  if (forbiddenMatch) {
    throw new Error(
      `SQL seed bundle tidak boleh mengeksekusi pernyataan '${forbiddenMatch[1]}' di top-level.`
    );
  }
  checks.push("Bebas DELETE, TRUNCATE, DROP, ALTER, CREATE, GRANT, maupun REVOKE");

  const guardIdx = bundleSql.indexOf("DO $sparta_seed_guard$");
  const firstInsertIdx = bundleSql.indexOf("INSERT INTO public.stores");
  const validateIdx = bundleSql.indexOf("DO $sparta_seed_validate$");
  const commitIdx = bundleSql.lastIndexOf("COMMIT;");

  if (guardIdx === -1 || firstInsertIdx === -1 || guardIdx > firstInsertIdx) {
    throw new Error("Blok guard $sparta_seed_guard$ wajib berada sebelum INSERT pertama.");
  }
  if (validateIdx === -1 || validateIdx < firstInsertIdx || validateIdx > commitIdx) {
    throw new Error(
      "Blok validasi $sparta_seed_validate$ wajib berada setelah semua INSERT dan sebelum COMMIT;."
    );
  }
  if (
    !bundleSql.includes(`current_database() <> ${sqlString(EXPECTED_BUNDLE_DATABASE)}`) ||
    !bundleSql.includes(`current_user <> ${sqlString(EXPECTED_BUNDLE_ROLE)}`) ||
    !bundleSql.includes(`pg_advisory_xact_lock(${SEED_ADVISORY_LOCK_ID})`)
  ) {
    throw new Error("Pengaman pre-seed (current_database, current_user, advisory lock) tidak lengkap.");
  }
  for (const migration of eligibleMigrations) {
    if (
      !bundleSql.includes(sqlString(migration.name)) ||
      !bundleSql.includes(sqlString(migration.checksum))
    ) {
      throw new Error(
        `Validasi migration '${migration.name}' beserta checksum tidak ditemukan di guard pre-seed.`
      );
    }
  }
  checks.push("Guard pra-seeding memverifikasi database, role non-superuser, dan keutuhan 17 migration");

  for (const store of fixture.stores) {
    if (
      !bundleSql.includes(sqlString(store.id)) ||
      !bundleSql.includes(sqlString(store.kodeToko)) ||
      !bundleSql.includes(sqlString(store.namaToko)) ||
      !bundleSql.includes(`${store.latitudeText}, ${store.longitudeText}`)
    ) {
      throw new Error(`Data toko '${store.kodeToko}' tidak lengkap pada SQL seed bundle.`);
    }
  }
  checks.push("Seluruh 30 toko DMY001-DMY030 beserta koordinat presisi termuat");

  const bcryptMatches = bundleSql.match(/\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}/g) || [];
  const distinctHashes = new Set(bcryptMatches);
  if (distinctHashes.size !== fixture.accounts.length) {
    throw new Error(
      `Harus terdapat ${fixture.accounts.length} hash bcrypt unik pada SQL seed bundle, ditemukan ${distinctHashes.size}.`
    );
  }
  for (const acc of fixture.accounts) {
    if (
      !bundleSql.includes(sqlString(acc.id)) ||
      !bundleSql.includes(sqlString(acc.nik)) ||
      !bundleSql.includes(sqlString(acc.email))
    ) {
      throw new Error(`Data akun '${acc.id}' tidak lengkap pada SQL seed bundle.`);
    }
  }
  const usersInsertMatch = bundleSql.match(
    /INSERT INTO public\.users[\s\S]*?ON CONFLICT \(id\) DO UPDATE SET[\s\S]*?;/
  );
  if (!usersInsertMatch) {
    throw new Error("Blok INSERT INTO public.users tidak ditemukan pada SQL seed bundle.");
  }
  if (usersInsertMatch[0].includes("'ADMIN'")) {
    throw new Error("SQL seed bundle dilarang menyertakan system_role 'ADMIN' pada INSERT INTO public.users.");
  }
  const userHashes = extractUserHashesFromSeedSql(bundleSql);
  if (userHashes.size !== fixture.accounts.length) {
    throw new Error(
      `Jumlah pasangan (id, password_hash) pada INSERT INTO public.users harus ${fixture.accounts.length}, ditemukan ${userHashes.size}.`
    );
  }
  const isNonRotationSql = bundleSql.includes(
    "COALESCE(public.users.password_hash, EXCLUDED.password_hash)"
  );
  if (isNonRotationSql) {
    const hashGuardIdx = bundleSql.indexOf("DO $sparta_seed_hash_guard$");
    const usersInsertIdx = bundleSql.indexOf("INSERT INTO public.users");
    if (
      hashGuardIdx === -1 ||
      hashGuardIdx > usersInsertIdx ||
      !bundleSql.includes("ABORT_DUMMY_SEED_HASH_MISMATCH")
    ) {
      throw new Error(
        "Mode non-rotasi wajib menyertakan blok guard $sparta_seed_hash_guard$ (ABORT_DUMMY_SEED_HASH_MISMATCH) sebelum INSERT INTO public.users."
      );
    }
  }
  checks.push("Seluruh 57 akun (56 cabang + 1 HO Admin non-ADMIN) dengan 57 hash bcrypt unik termuat");

  for (const perm of fixture.rolePermissions) {
    if (!bundleSql.includes(sqlString(perm.id))) {
      throw new Error(`Role permission '${perm.id}' hilang dari SQL seed bundle.`);
    }
  }
  checks.push(`Seluruh ${fixture.rolePermissions.length} role_permissions termuat`);

  const bundleSha256 = crypto.createHash("sha256").update(bundleSql, "utf8").digest("hex");
  return {
    branchesCount: fixture.branches.length,
    storesCount: fixture.stores.length,
    accountsCount: fixture.accounts.length,
    rolePermissionsCount: fixture.rolePermissions.length,
    distinctBcryptHashesCount: distinctHashes.size,
    eligibleMigrationsCheckedCount: eligibleMigrations.length,
    bundleSha256,
    checks,
  };
}

function parseArgs(argv: readonly string[]): {
  checkOnly: boolean;
  rotatePasswords: boolean;
  outPath: string;
  credentialsOutPath: string;
  help: boolean;
} {
  let checkOnly = false;
  let rotatePasswords = false;
  let outPath = DEFAULT_SEED_BUNDLE_PATH;
  let credentialsOutPath = DEFAULT_CREDENTIALS_OUTPUT_PATH;
  let help = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--check") {
      checkOnly = true;
    } else if (arg === "--rotate-passwords") {
      rotatePasswords = true;
    } else if (arg === "--help" || arg === "-h") {
      help = true;
    } else if (arg.startsWith("--out=")) {
      const val = arg.slice("--out=".length).trim();
      if (!val) throw new Error("Nilai --out tidak boleh kosong.");
      outPath = path.resolve(process.cwd(), val);
    } else if (arg.startsWith("--credentials-out=")) {
      const val = arg.slice("--credentials-out=".length).trim();
      if (!val) throw new Error("Nilai --credentials-out tidak boleh kosong.");
      credentialsOutPath = val;
    } else {
      throw new Error(`Opsi tidak dikenal: '${arg}'.`);
    }
  }

  return { checkOnly, rotatePasswords, outPath, credentialsOutPath, help };
}

export interface GenerateOrReuseSeedBundleResult {
  status: "WRITTEN" | "REUSED_EXISTING" | "ROTATED";
  credentialsWritten: boolean;
  credentialsMatchedCount: number;
  report: SeedBundleValidationReport;
}

export async function generateOrReuseSeedBundle(options: {
  outPath: string;
  credentialsOutPath: string;
  fixture: DummyMasterFixture;
  eligibleMigrations: readonly MigrationFileEntry[];
  rotatePasswords?: boolean;
  bcryptRounds?: number;
}): Promise<GenerateOrReuseSeedBundleResult> {
  const rotatePasswords = Boolean(options.rotatePasswords);
  const rounds = options.bcryptRounds ?? 12;
  const sqlExists = fs.existsSync(options.outPath);
  const credsExists = fs.existsSync(options.credentialsOutPath);

  if (!rotatePasswords) {
    if (credsExists) {
      const existingCreds = loadExistingDummyCredentials(
        options.credentialsOutPath,
        options.fixture
      );

      if (sqlExists) {
        const existingSql = fs.readFileSync(options.outPath, "utf8");
        const { verifiedCount, hashesByUserId } =
          await verifyCredentialsMatchSeedSql(existingCreds, existingSql);

        // Pastikan generator memelihara struktur SQL terbaru tanpa menimpa hash atau kredensial
        const rebuiltSql = buildDummySeedBundleSql(
          options.fixture,
          hashesByUserId,
          options.eligibleMigrations,
          { rotatePasswords: false }
        );

        if (rebuiltSql === existingSql) {
          const existingReport = validateSeedBundleSqlOffline(
            existingSql,
            options.fixture,
            options.eligibleMigrations
          );
          return {
            status: "REUSED_EXISTING",
            credentialsWritten: false,
            credentialsMatchedCount: verifiedCount,
            report: existingReport,
          };
        }

        const updatedReport = validateSeedBundleSqlOffline(
          rebuiltSql,
          options.fixture,
          options.eligibleMigrations
        );
        for (const cred of existingCreds) {
          if (rebuiltSql.includes(cred.password)) {
            throw new Error(
              "SECURITY_VIOLATION: Password plaintext terdeteksi di dalam file SQL bundle."
            );
          }
        }
        fs.writeFileSync(options.outPath, rebuiltSql, { encoding: "utf8" });
        return {
          status: "WRITTEN",
          credentialsWritten: false,
          credentialsMatchedCount: verifiedCount,
          report: updatedReport,
        };
      }

      const hashesByUserId = new Map<string, string>();
      for (const cred of existingCreds) {
        hashesByUserId.set(cred.id, await bcrypt.hash(cred.password, rounds));
      }
      const sql = buildDummySeedBundleSql(
        options.fixture,
        hashesByUserId,
        options.eligibleMigrations,
        { rotatePasswords: false }
      );
      const report = validateSeedBundleSqlOffline(
        sql,
        options.fixture,
        options.eligibleMigrations
      );
      for (const cred of existingCreds) {
        if (sql.includes(cred.password)) {
          throw new Error(
            "SECURITY_VIOLATION: Password plaintext terdeteksi di dalam file SQL bundle."
          );
        }
      }
      fs.mkdirSync(path.dirname(options.outPath), { recursive: true });
      fs.writeFileSync(options.outPath, sql, { encoding: "utf8" });
      return {
        status: "WRITTEN",
        credentialsWritten: false,
        credentialsMatchedCount: existingCreds.length,
        report,
      };
    }

    if (sqlExists) {
      throw new Error(
        `MISSING_CREDENTIALS_FOR_EXISTING_BUNDLE: SQL seeding bundle sudah ada di '${options.outPath}', tetapi file kredensial '${options.credentialsOutPath}' tidak ditemukan. Regenerasi dibatalkan agar tidak menciptakan ketidakcocokan password. Gunakan --rotate-passwords secara eksplisit jika ingin merotasi seluruh password.`
      );
    }
  }

  const { credentials, hashesByUserId } = await generateDummyCredentialsWithHashes(
    options.fixture,
    { bcryptRounds: rounds }
  );
  const sql = buildDummySeedBundleSql(
    options.fixture,
    hashesByUserId,
    options.eligibleMigrations,
    { rotatePasswords }
  );
  const report = validateSeedBundleSqlOffline(
    sql,
    options.fixture,
    options.eligibleMigrations
  );
  for (const cred of credentials) {
    if (sql.includes(cred.password)) {
      throw new Error(
        "SECURITY_VIOLATION: Password plaintext terdeteksi di dalam file SQL bundle."
      );
    }
  }

  fs.mkdirSync(path.dirname(options.outPath), { recursive: true });
  fs.writeFileSync(options.outPath, sql, { encoding: "utf8" });

  fs.mkdirSync(path.dirname(options.credentialsOutPath), { recursive: true });
  fs.writeFileSync(
    options.credentialsOutPath,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        targetDatabase: EXPECTED_BUNDLE_DATABASE,
        seedBundlePath: path.relative(process.cwd(), options.outPath).replace(/\\/g, "/"),
        seedBundleSha256: report.bundleSha256,
        note: "RAHASIA/INTERNAL — File ini berada di folder gitignored dan JANGAN pernah di-commit atau dibagikan di log.",
        accountsCount: credentials.length,
        accounts: credentials,
      },
      null,
      2
    ),
    { encoding: "utf8", mode: 0o600 }
  );

  return {
    status: rotatePasswords ? "ROTATED" : "WRITTEN",
    credentialsWritten: true,
    credentialsMatchedCount: credentials.length,
    report,
  };
}

async function main() {
  const { checkOnly, rotatePasswords, outPath, credentialsOutPath, help } =
    parseArgs(process.argv.slice(2));

  if (help) {
    console.log(`
SPARTA SIAGA — Offline Dummy SQL Seeding Bundle Generator

Usage:
  tsx scripts/dummy/generate-seed-bundle.ts [--check] [--rotate-passwords] [--out=<path>] [--credentials-out=<path>]
`);
    return;
  }

  const fixture = loadDummyMasterFixture();
  validateDummyFixtureOffline(fixture);

  const allMigrations = (await loadMigrationFiles()) as MigrationFileEntry[];
  const { eligible } = selectEligibleDummyMigrations(allMigrations);
  const resolvedCredentialsPath = validateCredentialsExportPath(credentialsOutPath);

  if (checkOnly) {
    if (!fs.existsSync(outPath)) {
      throw new Error(
        `SQL seeding bundle belum ada di ${outPath}. Jalankan 'pnpm dummy:bundle:seed'.`
      );
    }
    const existingSql = fs.readFileSync(outPath, "utf8");
    const report = validateSeedBundleSqlOffline(existingSql, fixture, eligible);
    let credentialsMatchedCount: number | null = null;
    if (fs.existsSync(resolvedCredentialsPath)) {
      const existingCreds = loadExistingDummyCredentials(
        resolvedCredentialsPath,
        fixture
      );
      const matchRes = await verifyCredentialsMatchSeedSql(existingCreds, existingSql);
      credentialsMatchedCount = matchRes.verifiedCount;
    }
    console.log(
      JSON.stringify(
        {
          mode: "check",
          status: "VALID",
          outPath: path.relative(process.cwd(), outPath).replace(/\\/g, "/"),
          credentialsPath: fs.existsSync(resolvedCredentialsPath)
            ? path.relative(process.cwd(), resolvedCredentialsPath).replace(/\\/g, "/")
            : null,
          credentialsMatchedCount,
          ...report,
        },
        null,
        2
      )
    );
    return;
  }

  const outcome = await generateOrReuseSeedBundle({
    outPath,
    credentialsOutPath: resolvedCredentialsPath,
    fixture,
    eligibleMigrations: eligible,
    rotatePasswords,
    bcryptRounds: 12,
  });

  console.log(
    JSON.stringify(
      {
        mode: "generate",
        status: outcome.status,
        credentialsWritten: outcome.credentialsWritten,
        credentialsMatchedCount: outcome.credentialsMatchedCount,
        outPath: path.relative(process.cwd(), outPath).replace(/\\/g, "/"),
        credentialsPath: path
          .relative(process.cwd(), resolvedCredentialsPath)
          .replace(/\\/g, "/"),
        ...outcome.report,
      },
      null,
      2
    )
  );
}

const isMainModule =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMainModule) {
  main().catch((error) => {
    console.error(
      "[DummySeedBundle] Gagal:",
      error instanceof Error ? error.message : error
    );
    process.exit(1);
  });
}
