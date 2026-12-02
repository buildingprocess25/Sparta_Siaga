import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  ADVISORY_LOCK_ID,
  DEFERRED_MIGRATIONS,
  loadMigrationFiles,
} from "../migrate-production.mjs";

export const DEFAULT_BUNDLE_OUTPUT_PATH = path.join(
  process.cwd(),
  "database",
  "dummy",
  "bundles",
  "siaga_dummy_migrations_001_to_017.sql"
);

export const EXPECTED_BUNDLE_DATABASE = "siaga_dummy";
export const EXPECTED_BUNDLE_ROLE = "siaga_dummy_migrator";
export const DUMMY_APP_ROLE = "siaga_dummy_app";
export const LEGACY_COMBINED_MIGRATION =
  "019_sparta_portal_master_and_provisioning.sql";

export interface MigrationFileEntry {
  name: string;
  fullPath: string;
  content: string;
  checksum: string;
}

export interface EligibleMigrationSelection {
  eligible: MigrationFileEntry[];
  deferred: MigrationFileEntry[];
}

export interface BundleValidationReport {
  eligibleCount: number;
  deferredExcludedCount: number;
  bundleSha256: string;
  checks: string[];
}

export function selectEligibleDummyMigrations(
  allMigrations: readonly MigrationFileEntry[]
): EligibleMigrationSelection {
  const eligible: MigrationFileEntry[] = [];
  const deferred: MigrationFileEntry[] = [];

  for (const migration of allMigrations) {
    if (
      DEFERRED_MIGRATIONS.has(migration.name) ||
      migration.name === LEGACY_COMBINED_MIGRATION
    ) {
      deferred.push(migration);
    } else {
      eligible.push(migration);
    }
  }

  return { eligible, deferred };
}

function getMigrationPrefix(name: string): string {
  const match = name.match(/^(\d{3})_/);
  if (!match) {
    throw new Error(
      `Nama migration '${name}' tidak memiliki prefix 3 digit yang valid.`
    );
  }
  return match[1];
}

function assertMigrationSqlBundleSafe(migration: MigrationFileEntry): void {
  const prefix = getMigrationPrefix(migration.name);
  const migTag = `$sparta_mig_${prefix}$`;
  const sqlTag = `$sparta_sql_${prefix}$`;

  if (migration.content.includes(migTag) || migration.content.includes(sqlTag)) {
    throw new Error(
      `Migration '${migration.name}' mengandung delimiter internal terlarang (${migTag} / ${sqlTag}).`
    );
  }

  if (/\bCONCURRENTLY\b/i.test(migration.content)) {
    throw new Error(
      `Migration '${migration.name}' menggunakan CONCURRENTLY yang tidak kompatibel dalam blok transaksi tunggal.`
    );
  }

  // Strip blok dollar-quoted (seperti DO $$ BEGIN ... END $$;) sebelum mengecek transaksi top-level
  const outsideDollarQuotes = migration.content.replace(
    /\$([A-Za-z_][A-Za-z0-9_]*)?\$[\s\S]*?\$\1\$/g,
    " "
  );
  const lines = outsideDollarQuotes.split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("--")) continue;
    if (/^(?:START\s+TRANSACTION|BEGIN(?:\s+(?:TRANSACTION|WORK))?|COMMIT(?:\s+(?:TRANSACTION|WORK))?|ROLLBACK(?:\s+(?:TRANSACTION|WORK))?)\s*;?$/i.test(trimmed)) {
      throw new Error(
        `Migration '${migration.name}' mengandung perintah transaksi top-level '${trimmed}' yang tidak kompatibel dengan bundle atomik.`
      );
    }
  }
}

function buildPreflight015Block(): string {
  return [
    "-- Preflight kompatibilitas tabel report_approval_outbox (sebelum migration 015)",
    "-- Mengikuti logika verifyReportApprovalOutboxCompatibility di scripts/migrate-production.mjs:",
    "--   * Pada database baru/kosong (tabel belum ada) -> lolos aman dan dibuat oleh migration 015.",
    "--   * Jika tabel sudah ada -> wajib memiliki 21 kolom, PK(id), dan UNIQUE(report_id).",
    "DO $sparta_preflight_015$",
    "DECLARE",
    "  v_applied BOOLEAN;",
    "  v_missing TEXT[];",
    "  v_mismatches TEXT[];",
    "  v_has_pk BOOLEAN;",
    "  v_has_uq BOOLEAN;",
    "  v_req RECORD;",
    "  v_udt TEXT;",
    "  v_dtype TEXT;",
    "BEGIN",
    "  SELECT EXISTS (",
    "    SELECT 1 FROM public.sparta_schema_migrations",
    "    WHERE name = '015_report_approval_outbox.sql'",
    "  ) INTO v_applied;",
    "",
    "  IF v_applied THEN",
    "    RETURN;",
    "  END IF;",
    "",
    "  IF to_regclass('public.report_approval_outbox') IS NULL THEN",
    "    RAISE NOTICE '[Preflight 015] Table report_approval_outbox belum ada (DB baru/kosong); akan dibuat oleh migration 015.';",
    "    RETURN;",
    "  END IF;",
    "",
    "  v_missing := ARRAY[]::TEXT[];",
    "  v_mismatches := ARRAY[]::TEXT[];",
    "",
    "  FOR v_req IN",
    "    SELECT *",
    "    FROM (VALUES",
    "      ('id', ARRAY['varchar','text']),",
    "      ('report_id', ARRAY['text','varchar']),",
    "      ('decision', ARRAY['varchar','text']),",
    "      ('outcome_status', ARRAY['varchar','text']),",
    "      ('disaster_type', ARRAY['varchar','text']),",
    "      ('report_origin', ARRAY['varchar','text']),",
    "      ('branch', ARRAY['varchar','text']),",
    "      ('store_id', ARRAY['varchar','text']),",
    "      ('store_name', ARRAY['varchar','text']),",
    "      ('location_city', ARRAY['varchar','text']),",
    "      ('decided_by_user_id', ARRAY['varchar','text']),",
    "      ('decided_by_name', ARRAY['varchar','text']),",
    "      ('decided_by_role', ARRAY['varchar','text']),",
    "      ('decided_at', ARRAY['varchar','text']),",
    "      ('decision_notes', ARRAY['text','varchar']),",
    "      ('condition', ARRAY['varchar','text']),",
    "      ('evidence_count', ARRAY['int4','int8','int2','integer']),",
    "      ('published_to_ho', ARRAY['bool','boolean']),",
    "      ('payload', ARRAY['jsonb','json']),",
    "      ('processed_at', ARRAY['timestamptz','timestamp']),",
    "      ('created_at', ARRAY['timestamptz','timestamp'])",
    "    ) AS req(col_name, acceptable_udts)",
    "  LOOP",
    "    SELECT LOWER(c.udt_name), LOWER(c.data_type)",
    "    INTO v_udt, v_dtype",
    "    FROM information_schema.columns c",
    "    WHERE c.table_schema = 'public'",
    "      AND c.table_name = 'report_approval_outbox'",
    "      AND LOWER(c.column_name) = v_req.col_name",
    "    LIMIT 1;",
    "",
    "    IF v_udt IS NULL THEN",
    "      v_missing := array_append(v_missing, v_req.col_name);",
    "    ELSIF NOT EXISTS (",
    "      SELECT 1",
    "      FROM unnest(v_req.acceptable_udts) AS a(acc)",
    "      WHERE v_udt = a.acc OR v_dtype LIKE '%' || a.acc || '%'",
    "    ) THEN",
    "      v_mismatches := array_append(v_mismatches, format('%s (%s/%s)', v_req.col_name, v_udt, v_dtype));",
    "    END IF;",
    "  END LOOP;",
    "",
    "  IF array_length(v_missing, 1) IS NOT NULL THEN",
    "    RAISE EXCEPTION 'PREFLIGHT_015_ERROR: Kolom hilang pada report_approval_outbox: %', array_to_string(v_missing, ', ');",
    "  END IF;",
    "",
    "  IF array_length(v_mismatches, 1) IS NOT NULL THEN",
    "    RAISE EXCEPTION 'PREFLIGHT_015_ERROR: Tipe kolom tidak cocok pada report_approval_outbox: %', array_to_string(v_mismatches, ', ');",
    "  END IF;",
    "",
    "  SELECT EXISTS (",
    "    SELECT 1",
    "    FROM information_schema.table_constraints tc",
    "    JOIN information_schema.key_column_usage kcu",
    "      ON tc.constraint_name = kcu.constraint_name",
    "      AND tc.table_schema = kcu.table_schema",
    "    WHERE tc.table_schema = 'public'",
    "      AND tc.table_name = 'report_approval_outbox'",
    "      AND tc.constraint_type = 'PRIMARY KEY'",
    "      AND LOWER(kcu.column_name) = 'id'",
    "  ) INTO v_has_pk;",
    "",
    "  IF NOT v_has_pk THEN",
    "    RAISE EXCEPTION 'PREFLIGHT_015_ERROR: PRIMARY KEY (id) pada report_approval_outbox tidak ditemukan.';",
    "  END IF;",
    "",
    "  SELECT EXISTS (",
    "    SELECT 1",
    "    FROM information_schema.table_constraints tc",
    "    JOIN information_schema.key_column_usage kcu",
    "      ON tc.constraint_name = kcu.constraint_name",
    "      AND tc.table_schema = kcu.table_schema",
    "    WHERE tc.table_schema = 'public'",
    "      AND tc.table_name = 'report_approval_outbox'",
    "      AND tc.constraint_type = 'UNIQUE'",
    "      AND LOWER(kcu.column_name) = 'report_id'",
    "  ) OR EXISTS (",
    "    SELECT 1",
    "    FROM pg_indexes",
    "    WHERE schemaname = 'public'",
    "      AND tablename = 'report_approval_outbox'",
    "      AND indexdef ILIKE '%UNIQUE%'",
    "      AND indexdef ILIKE '%(report_id)%'",
    "  ) INTO v_has_uq;",
    "",
    "  IF NOT v_has_uq THEN",
    "    RAISE EXCEPTION 'PREFLIGHT_015_ERROR: UNIQUE constraint atau unique index pada report_id tidak ditemukan.';",
    "  END IF;",
    "",
    "  RAISE NOTICE '[Preflight 015] Struktur report_approval_outbox yang sudah ada dinyatakan kompatibel.';",
    "END",
    "$sparta_preflight_015$;",
  ].join("\n");
}

function normalizeSqlContent(content: string): string {
  return content.replace(/\r\n/g, "\n").trimEnd();
}

export function buildDummyMigrationBundleSql(
  allMigrations: readonly MigrationFileEntry[]
): {
  sql: string;
  eligible: MigrationFileEntry[];
  deferred: MigrationFileEntry[];
} {
  const { eligible, deferred } = selectEligibleDummyMigrations(allMigrations);
  if (eligible.length === 0) {
    throw new Error("Tidak ada file migration eligible yang ditemukan.");
  }

  for (const migration of eligible) {
    assertMigrationSqlBundleSafe(migration);
  }

  const lines: string[] = [
    "-- ============================================================================",
    "-- SPARTA SIAGA — Offline SQL Migration Bundle untuk Database `siaga_dummy`",
    "-- Dihasilkan secara deterministik oleh: scripts/dummy/generate-migration-bundle.ts",
    "-- Sumber kebenaran: database/migrations/*.sql + scripts/migrate-production.mjs",
    "--",
    `-- Target Database Wajib : ${EXPECTED_BUNDLE_DATABASE}`,
    `-- Target Role Wajib     : ${EXPECTED_BUNDLE_ROLE}`,
    `-- Jumlah Migration      : ${eligible.length} eligible (${deferred.length} deferred dikecualikan)`,
    "--",
    "-- Kompatibilitas Eksekusi:",
    "--   * psql (Dokploy) : psql -h 127.0.0.1 -U siaga_dummy_migrator -d siaga_dummy -v ON_ERROR_STOP=1 -f database/dummy/bundles/siaga_dummy_migrations_001_to_017.sql",
    "--   * Beekeeper      : Hubungkan ke siaga_dummy sebagai siaga_dummy_migrator, lalu jalankan seluruh script sekaligus.",
    "--",
    "-- Daftar Migration Disertakan (SHA-256):",
    ...eligible.map((m) => `--   [ELIGIBLE] ${m.name} (${m.checksum})`),
    "--",
    "-- Daftar Migration Dikecualikan (Deferred / Portal):",
    ...deferred.map((m) => `--   [EXCLUDED] ${m.name}`),
    "-- ============================================================================",
    "",
    "BEGIN;",
    "",
    "-- 1. Pengaman Wajib Database, Role, Non-Superuser, dan Transaction Advisory Lock",
    "DO $sparta_guard$",
    "DECLARE",
    "  v_is_super BOOLEAN;",
    "BEGIN",
    `  IF current_database() <> '${EXPECTED_BUNDLE_DATABASE}' THEN`,
    `    RAISE EXCEPTION 'ABORT_DUMMY_MIGRATION: Database aktif harus ${EXPECTED_BUNDLE_DATABASE}, bukan %', current_database();`,
    "  END IF;",
    "",
    `  IF current_user <> '${EXPECTED_BUNDLE_ROLE}' THEN`,
    `    RAISE EXCEPTION 'ABORT_DUMMY_MIGRATION: Role aktif harus ${EXPECTED_BUNDLE_ROLE}, bukan %', current_user;`,
    "  END IF;",
    "",
    "  SELECT r.rolsuper INTO v_is_super",
    "  FROM pg_roles r",
    "  WHERE r.rolname = current_user;",
    "",
    "  IF COALESCE(v_is_super, TRUE) THEN",
    "    RAISE EXCEPTION 'ABORT_DUMMY_MIGRATION: Eksekusi menggunakan superuser dilarang.';",
    "  END IF;",
    "",
    `  PERFORM pg_advisory_xact_lock(${ADVISORY_LOCK_ID});`,
    "END",
    "$sparta_guard$;",
    "",
    "-- 2. Tabel Ledger Histori Migration & Penguncian Hak Akses Role Aplikasi",
    "CREATE TABLE IF NOT EXISTS public.sparta_schema_migrations (",
    "  name VARCHAR(255) PRIMARY KEY,",
    "  checksum VARCHAR(64) NOT NULL,",
    "  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()",
    ");",
    "",
    "REVOKE ALL PRIVILEGES ON TABLE public.sparta_schema_migrations FROM PUBLIC;",
    `REVOKE ALL PRIVILEGES ON TABLE public.sparta_schema_migrations FROM ${DUMMY_APP_ROLE};`,
    `GRANT SELECT ON TABLE public.sparta_schema_migrations TO ${DUMMY_APP_ROLE};`,
    "",
    "-- 3. Guard Legacy Combined Migration (019)",
    "DO $sparta_legacy_guard$",
    "BEGIN",
    "  IF EXISTS (",
    "    SELECT 1 FROM public.sparta_schema_migrations",
    `    WHERE name = '${LEGACY_COMBINED_MIGRATION}'`,
    "  ) THEN",
    `    RAISE EXCEPTION 'ABORT_DUMMY_MIGRATION: Legacy combined migration ${LEGACY_COMBINED_MIGRATION} tercatat di ledger.';`,
    "  END IF;",
    "END",
    "$sparta_legacy_guard$;",
    "",
  ];

  for (const migration of eligible) {
    const prefix = getMigrationPrefix(migration.name);
    if (prefix === "015") {
      lines.push(buildPreflight015Block(), "");
    }

    const body = normalizeSqlContent(migration.content);
    lines.push(
      `-- ----------------------------------------------------------------------------`,
      `-- Migration: ${migration.name}`,
      `-- SHA-256  : ${migration.checksum}`,
      `-- ----------------------------------------------------------------------------`,
      `DO $sparta_mig_${prefix}$`,
      "DECLARE",
      `  v_name CONSTANT VARCHAR(255) := '${migration.name}';`,
      `  v_checksum CONSTANT VARCHAR(64) := '${migration.checksum}';`,
      "  v_recorded VARCHAR(64);",
      "BEGIN",
      "  SELECT checksum INTO v_recorded",
      "  FROM public.sparta_schema_migrations",
      "  WHERE name = v_name;",
      "",
      "  IF v_recorded IS NOT NULL THEN",
      "    IF v_recorded <> v_checksum THEN",
      "      RAISE EXCEPTION 'CHECKSUM_DRIFT on % (recorded=%, expected=%)', v_name, v_recorded, v_checksum;",
      "    END IF;",
      "    RAISE NOTICE '[SKIP] % sudah terpasang (checksum terverifikasi).', v_name;",
      "    RETURN;",
      "  END IF;",
      "",
      "  RAISE NOTICE '[APPLY] % ...', v_name;",
      `  EXECUTE $sparta_sql_${prefix}$`,
      body,
      `$sparta_sql_${prefix}$;`,
      "",
      "  INSERT INTO public.sparta_schema_migrations (name, checksum)",
      "  VALUES (v_name, v_checksum);",
      "END",
      `$sparta_mig_${prefix}$;`,
      ""
    );
  }

  lines.push(
    "-- 4. Penguncian Akhir Hak Akses Minimum untuk Role Aplikasi Dummy",
    `REVOKE CREATE ON SCHEMA public FROM ${DUMMY_APP_ROLE};`,
    `REVOKE TRUNCATE ON ALL TABLES IN SCHEMA public FROM ${DUMMY_APP_ROLE};`,
    "REVOKE ALL PRIVILEGES ON TABLE public.sparta_schema_migrations FROM PUBLIC;",
    `REVOKE ALL PRIVILEGES ON TABLE public.sparta_schema_migrations FROM ${DUMMY_APP_ROLE};`,
    `GRANT SELECT ON TABLE public.sparta_schema_migrations TO ${DUMMY_APP_ROLE};`,
    "",
    "COMMIT;",
    ""
  );

  return {
    sql: lines.join("\n"),
    eligible,
    deferred,
  };
}

export function validateBundleSqlOffline(
  bundleSql: string,
  allMigrations: readonly MigrationFileEntry[]
): BundleValidationReport {
  const { eligible, deferred } = selectEligibleDummyMigrations(allMigrations);
  const checks: string[] = [];

  const nonCommentLines = bundleSql
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("--"));

  if (nonCommentLines[0] !== "BEGIN;") {
    throw new Error("Bundle SQL wajib dimulai dengan transaksi 'BEGIN;'.");
  }
  if (nonCommentLines[nonCommentLines.length - 1] !== "COMMIT;") {
    throw new Error("Bundle SQL wajib diakhiri dengan 'COMMIT;'.");
  }
  checks.push("Struktur transaksi tunggal BEGIN; ... COMMIT; valid");

  // Tidak boleh ada meta-command psql (\set, \if, \c, \echo, dll.) pada level baris SQL
  for (const line of nonCommentLines) {
    if (line.startsWith("\\")) {
      throw new Error(
        `Bundle SQL mengandung meta-command khusus psql '${line}' sehingga tidak kompatibel dengan Beekeeper.`
      );
    }
  }
  checks.push("Bebas meta-command psql (kompatibel psql & Beekeeper)");

  const guardIndex = bundleSql.indexOf("DO $sparta_guard$");
  const firstCreateIndex = bundleSql.indexOf("CREATE TABLE IF NOT EXISTS public.sparta_schema_migrations");
  if (guardIndex === -1 || firstCreateIndex === -1 || guardIndex > firstCreateIndex) {
    throw new Error("Blok guard $sparta_guard$ wajib berada sebelum CREATE TABLE apa pun.");
  }
  if (
    !bundleSql.includes(`current_database() <> '${EXPECTED_BUNDLE_DATABASE}'`) ||
    !bundleSql.includes(`current_user <> '${EXPECTED_BUNDLE_ROLE}'`) ||
    !bundleSql.includes(`pg_advisory_xact_lock(${ADVISORY_LOCK_ID})`)
  ) {
    throw new Error("Pengaman current_database(), current_user, atau pg_advisory_xact_lock tidak lengkap.");
  }
  checks.push("Pengaman current_database() = 'siaga_dummy', current_user = 'siaga_dummy_migrator', dan advisory lock terpasang sebelum DDL");

  const preflight015Idx = bundleSql.indexOf("DO $sparta_preflight_015$");
  const mig015Idx = bundleSql.indexOf("DO $sparta_mig_015$");
  if (preflight015Idx === -1 || mig015Idx === -1 || preflight015Idx > mig015Idx) {
    throw new Error("Preflight compatibility check 015 harus berada tepat sebelum migration 015.");
  }
  if (!bundleSql.includes("to_regclass('public.report_approval_outbox') IS NULL")) {
    throw new Error("Preflight 015 harus mendukung kondisi database baru/kosong.");
  }
  checks.push("Preflight compatibility check 015 (aman untuk DB kosong & eksisting) terpasang sebelum 015");

  let lastOrderIdx = -1;
  for (const migration of eligible) {
    const prefix = getMigrationPrefix(migration.name);
    const migOpen = `DO $sparta_mig_${prefix}$`;
    const migClose = `$sparta_mig_${prefix}$;`;
    const sqlOpen = `EXECUTE $sparta_sql_${prefix}$`;
    const sqlClose = `$sparta_sql_${prefix}$;`;

    const idx = bundleSql.indexOf(migOpen);
    if (idx === -1 || idx <= lastOrderIdx) {
      throw new Error(`Urutan migration '${migration.name}' tidak valid di bundle.`);
    }
    lastOrderIdx = idx;

    if (!bundleSql.includes(migClose) || !bundleSql.includes(sqlOpen) || !bundleSql.includes(sqlClose)) {
      throw new Error(`Tag dollar-quoting untuk '${migration.name}' tidak seimbang.`);
    }
    if (!bundleSql.includes(`v_name CONSTANT VARCHAR(255) := '${migration.name}';`)) {
      throw new Error(`Nama migration '${migration.name}' hilang di blok DO.`);
    }
    if (!bundleSql.includes(`v_checksum CONSTANT VARCHAR(64) := '${migration.checksum}';`)) {
      throw new Error(`Checksum migration '${migration.name}' tidak cocok di blok DO.`);
    }
  }
  checks.push(`${eligible.length} migration eligible (001..017) berurutan dengan checksum SHA-256 identik`);

  for (const defMig of deferred) {
    if (bundleSql.includes(`v_name CONSTANT VARCHAR(255) := '${defMig.name}';`)) {
      throw new Error(`Migration deferred '${defMig.name}' tidak boleh dieksekusi di bundle dummy.`);
    }
  }
  checks.push(`${deferred.length} migration deferred/Portal (${deferred.map((d) => getMigrationPrefix(d.name)).join(", ")}) terkecualikan`);

  if (
    !bundleSql.includes(`REVOKE ALL PRIVILEGES ON TABLE public.sparta_schema_migrations FROM ${DUMMY_APP_ROLE};`) ||
    !bundleSql.includes(`GRANT SELECT ON TABLE public.sparta_schema_migrations TO ${DUMMY_APP_ROLE};`)
  ) {
    throw new Error("Proteksi read-only sparta_schema_migrations untuk siaga_dummy_app tidak ditemukan.");
  }
  if (/GRANT\s+[^;]*(?:INSERT|UPDATE|DELETE|TRUNCATE|ALL)[^;]*\bON\s+(?:TABLE\s+)?(?:public\.)?sparta_schema_migrations\b[^;]*\bTO\s+siaga_dummy_app\b/i.test(bundleSql)) {
    throw new Error("Role siaga_dummy_app tidak boleh diberi hak tulis pada sparta_schema_migrations.");
  }
  checks.push("Tabel sparta_schema_migrations terkunci SELECT-only bagi siaga_dummy_app");

  const bundleSha256 = crypto.createHash("sha256").update(bundleSql, "utf8").digest("hex");
  return {
    eligibleCount: eligible.length,
    deferredExcludedCount: deferred.length,
    bundleSha256,
    checks,
  };
}

function parseArgs(argv: readonly string[]): {
  checkOnly: boolean;
  outPath: string;
  help: boolean;
} {
  let checkOnly = false;
  let outPath = DEFAULT_BUNDLE_OUTPUT_PATH;
  let help = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--check") {
      checkOnly = true;
    } else if (arg === "--help" || arg === "-h") {
      help = true;
    } else if (arg.startsWith("--out=")) {
      const target = arg.slice("--out=".length).trim();
      if (!target) throw new Error("Nilai --out tidak boleh kosong.");
      outPath = path.resolve(process.cwd(), target);
    } else if (arg === "--out") {
      const next = argv[i + 1];
      if (!next || next.startsWith("-")) {
        throw new Error("Opsi --out memerlukan path tujuan.");
      }
      outPath = path.resolve(process.cwd(), next.trim());
      i++;
    } else {
      throw new Error(`Opsi tidak dikenal: '${arg}'.`);
    }
  }

  return { checkOnly, outPath, help };
}

async function main() {
  const { checkOnly, outPath, help } = parseArgs(process.argv.slice(2));
  if (help) {
    console.log(`
SPARTA SIAGA — Offline Dummy SQL Migration Bundle Generator

Usage:
  tsx scripts/dummy/generate-migration-bundle.ts [--check] [--out=<path>]
`);
    return;
  }

  const allMigrations = (await loadMigrationFiles()) as MigrationFileEntry[];
  const { sql, eligible, deferred } = buildDummyMigrationBundleSql(allMigrations);
  const report = validateBundleSqlOffline(sql, allMigrations);

  if (checkOnly) {
    if (!fs.existsSync(outPath)) {
      throw new Error(
        `Bundle SQL belum ada di ${outPath}. Jalankan 'pnpm dummy:bundle:migrations'.`
      );
    }
    const existing = fs.readFileSync(outPath, "utf8");
    if (existing !== sql) {
      throw new Error(
        `Bundle SQL di ${outPath} tidak sinkron dengan database/migrations/*.sql. Jalankan 'pnpm dummy:bundle:migrations'.`
      );
    }
    console.log(
      JSON.stringify(
        {
          mode: "check",
          status: "UP_TO_DATE",
          outPath: path.relative(process.cwd(), outPath).replace(/\\/g, "/"),
          ...report,
          includedMigrations: eligible.map((m) => m.name),
          excludedDeferredMigrations: deferred.map((m) => m.name),
        },
        null,
        2
      )
    );
    return;
  }

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, sql, "utf8");

  console.log(
    JSON.stringify(
      {
        mode: "generate",
        status: "WRITTEN",
        outPath: path.relative(process.cwd(), outPath).replace(/\\/g, "/"),
        ...report,
        includedMigrations: eligible.map((m) => m.name),
        excludedDeferredMigrations: deferred.map((m) => m.name),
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
      "[DummyMigrationBundle] Gagal:",
      error instanceof Error ? error.message : error
    );
    process.exit(1);
  });
}
