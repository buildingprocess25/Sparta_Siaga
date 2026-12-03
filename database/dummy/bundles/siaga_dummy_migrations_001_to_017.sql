-- ============================================================================
-- SPARTA SIAGA — Offline SQL Migration Bundle untuk Database `siaga_dummy`
-- Dihasilkan secara deterministik oleh: scripts/dummy/generate-migration-bundle.ts
-- Sumber kebenaran: database/migrations/*.sql + scripts/migrate-production.mjs
--
-- Target Database Wajib : siaga_dummy
-- Target Role Wajib     : siaga_dummy_migrator
-- Jumlah Migration      : 18 eligible (3 deferred dikecualikan)
--
-- Kompatibilitas Eksekusi:
--   * psql (Dokploy) : psql -h 127.0.0.1 -U siaga_dummy_migrator -d siaga_dummy -v ON_ERROR_STOP=1 -f database/dummy/bundles/siaga_dummy_migrations_001_to_017.sql
--   * Beekeeper      : Hubungkan ke siaga_dummy sebagai siaga_dummy_migrator, lalu jalankan seluruh script sekaligus.
--
-- Daftar Migration Disertakan (SHA-256):
--   [ELIGIBLE] 001_production_baseline.sql (15327606300431b63095abf53362608962f35124f00a46f9319e4f3c46dbaf1b)
--   [ELIGIBLE] 002_earthquake_store_dedup.sql (7b21d4974fee81683735cc6979d91d459271e3d4af2b8b4fd64431926f66b537)
--   [ELIGIBLE] 003_milestone_progression.sql (ea1375fd8320e418f45ad9fb14ca19bd22ff36ed088512bb5bdaf2f113cfa0e4)
--   [ELIGIBLE] 004_external_ecosystem_api.sql (013843b2425992147492521bd931eaaa44c59f766b9b3d38e6fa9752fb43a97f)
--   [ELIGIBLE] 005_earthquake_facility_integration.sql (2d2b4b274ced58da53fed01e7317ae8ab365cc93dcda79a587b41400d902a39d)
--   [ELIGIBLE] 006_facility_incident_nullable_legacy_fields.sql (b7da083c39306c74e6b94f83faac9b1ee1451fe75ee66b661dcd45637a77bd47)
--   [ELIGIBLE] 007_notification_event_summary.sql (849ef521c80eee236f5f10c1007a0b71a7b8334145de115155f8e2fbd91190ed)
--   [ELIGIBLE] 008_phase2_operational_audit.sql (1e356367a0c0d0fc252df4a19e8b30572bc2d55e8d10ab8052f6a23268f482d7)
--   [ELIGIBLE] 009_notification_acknowledgment.sql (96e0f03a87afd30d0fed59f5022e2f77d500f3e68861c6ae669debde9fd6e1ae)
--   [ELIGIBLE] 010_notification_resolution.sql (88710d8ac1d2d85ddd0e2549d10de2564293a784194eabd972796711a40d25a9)
--   [ELIGIBLE] 011_incident_pic_history_auto_assign.sql (a0391cb6d754b5111f7db949b46b6fa822c4d3994c4ff7b10cdfb5a811d636cc)
--   [ELIGIBLE] 012_nullable_system_admin_fields.sql (3eda5c3f76a6693079f521b805730884825568a26380f07fa7b0e20b211fc6ec)
--   [ELIGIBLE] 013_user_sessions_and_token_version.sql (05d3dc3760da4f76fd2c683fddb2f39550bbbeaaabfdbcbb3170ed2ac894024a)
--   [ELIGIBLE] 014_system_settings_and_testing_mode.sql (31940807cb82ee70e0aeda89092ef40626da01a50aa6d749b415029d972fe47b)
--   [ELIGIBLE] 015_report_approval_outbox.sql (0de85b4388272ae65f6a222f40db2b1b92d090dcff4b576c2d2c2100ccf237ac)
--   [ELIGIBLE] 016_session_concurrency_and_token_encryption.sql (2fe1f9271485e5b614c559531d500a983cdd8f82d5fa3ab5f493a29f4eb83651)
--   [ELIGIBLE] 017_earthquake_shakemaps_and_facility_intensities.sql (9625163ac23b72d05d7f5a2174111d8ab6d58b1c648ea54995ca334daff799eb)
--   [ELIGIBLE] 022_drive_file_registry.sql (05b17662ec1637a6cd3e6855d4daf4511f2c68a465e4086f610e93b7107364f6)
--
-- Daftar Migration Dikecualikan (Deferred / Portal):
--   [EXCLUDED] 018_user_sync_metadata_and_sso_status.sql
--   [EXCLUDED] 020_sparta_user_provisioning_stage.sql
--   [EXCLUDED] 021_sparta_master_conversion_stage.sql
-- ============================================================================

BEGIN;

-- 1. Pengaman Wajib Database, Role, Non-Superuser, dan Transaction Advisory Lock
DO $sparta_guard$
DECLARE
  v_is_super BOOLEAN;
BEGIN
  IF current_database() <> 'siaga_dummy' THEN
    RAISE EXCEPTION 'ABORT_DUMMY_MIGRATION: Database aktif harus siaga_dummy, bukan %', current_database();
  END IF;

  IF current_user <> 'siaga_dummy_migrator' THEN
    RAISE EXCEPTION 'ABORT_DUMMY_MIGRATION: Role aktif harus siaga_dummy_migrator, bukan %', current_user;
  END IF;

  SELECT r.rolsuper INTO v_is_super
  FROM pg_roles r
  WHERE r.rolname = current_user;

  IF COALESCE(v_is_super, TRUE) THEN
    RAISE EXCEPTION 'ABORT_DUMMY_MIGRATION: Eksekusi menggunakan superuser dilarang.';
  END IF;

  PERFORM pg_advisory_xact_lock(7421839);
END
$sparta_guard$;

-- 2. Tabel Ledger Histori Migration & Penguncian Hak Akses Role Aplikasi
CREATE TABLE IF NOT EXISTS public.sparta_schema_migrations (
  name VARCHAR(255) PRIMARY KEY,
  checksum VARCHAR(64) NOT NULL,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

REVOKE ALL PRIVILEGES ON TABLE public.sparta_schema_migrations FROM PUBLIC;
REVOKE ALL PRIVILEGES ON TABLE public.sparta_schema_migrations FROM siaga_dummy_app;
GRANT SELECT ON TABLE public.sparta_schema_migrations TO siaga_dummy_app;

-- 3. Guard Legacy Combined Migration (019)
DO $sparta_legacy_guard$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.sparta_schema_migrations
    WHERE name = '019_sparta_portal_master_and_provisioning.sql'
  ) THEN
    RAISE EXCEPTION 'ABORT_DUMMY_MIGRATION: Legacy combined migration 019_sparta_portal_master_and_provisioning.sql tercatat di ledger.';
  END IF;
END
$sparta_legacy_guard$;

-- ----------------------------------------------------------------------------
-- Migration: 001_production_baseline.sql
-- SHA-256  : 15327606300431b63095abf53362608962f35124f00a46f9319e4f3c46dbaf1b
-- ----------------------------------------------------------------------------
DO $sparta_mig_001$
DECLARE
  v_name CONSTANT VARCHAR(255) := '001_production_baseline.sql';
  v_checksum CONSTANT VARCHAR(64) := '15327606300431b63095abf53362608962f35124f00a46f9319e4f3c46dbaf1b';
  v_recorded VARCHAR(64);
BEGIN
  SELECT checksum INTO v_recorded
  FROM public.sparta_schema_migrations
  WHERE name = v_name;

  IF v_recorded IS NOT NULL THEN
    IF v_recorded <> v_checksum THEN
      RAISE EXCEPTION 'CHECKSUM_DRIFT on % (recorded=%, expected=%)', v_name, v_recorded, v_checksum;
    END IF;
    RAISE NOTICE '[SKIP] % sudah terpasang (checksum terverifikasi).', v_name;
    RETURN;
  END IF;

  RAISE NOTICE '[APPLY] % ...', v_name;
  EXECUTE $sparta_sql_001$
-- ============================================================================
-- SPARTA SIAGA — 001_production_baseline.sql
-- Production baseline schema definition (additive, idempotent).
-- ============================================================================

-- 1. STORES
CREATE TABLE IF NOT EXISTS stores (
  id TEXT PRIMARY KEY,
  kode_toko TEXT,
  nama_toko TEXT,
  cabang TEXT,
  alamat TEXT,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  fr_type TEXT,
  branch_emergency_contact TEXT
);
CREATE INDEX IF NOT EXISTS idx_stores_cabang ON stores(cabang);
CREATE INDEX IF NOT EXISTS idx_stores_kode_toko ON stores(kode_toko);

-- 2. USERS
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  external_user_id TEXT,
  nik TEXT,
  name TEXT NOT NULL,
  email TEXT,
  system_role TEXT NOT NULL DEFAULT 'USER',
  business_role TEXT NOT NULL,
  scope TEXT NOT NULL DEFAULT 'BRANCH',
  branch TEXT,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  source TEXT NOT NULL DEFAULT 'LOCAL',
  password_hash TEXT,
  avatar_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_users_system_role ON users(system_role);
CREATE INDEX IF NOT EXISTS idx_users_branch ON users(branch);
CREATE INDEX IF NOT EXISTS idx_users_nik ON users(nik);

-- 3. INCIDENTS
CREATE TABLE IF NOT EXISTS incidents (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL,
  disaster_type TEXT NOT NULL,
  report_origin TEXT NOT NULL DEFAULT 'manual',
  earthquake_event_id TEXT,
  earthquake_source TEXT,
  earthquake_provenance TEXT,
  tkp_type TEXT,
  store_id TEXT NOT NULL,
  store_name TEXT NOT NULL,
  branch TEXT NOT NULL,
  location_city TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'verifying',
  progress INTEGER NOT NULL DEFAULT 0,
  disaster_metadata JSONB,
  affected_stores JSONB,
  affected_store_count INT DEFAULT 0,
  danger_store_count INT DEFAULT 0,
  field_photos JSONB DEFAULT '[]'::jsonb,
  verification JSONB,
  maintenance_ticket JSONB,
  timeline JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  closed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_incidents_status ON incidents(status);
CREATE INDEX IF NOT EXISTS idx_incidents_created_at ON incidents(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_incidents_store_id ON incidents(store_id);
CREATE INDEX IF NOT EXISTS idx_incidents_branch ON incidents(branch);
CREATE INDEX IF NOT EXISTS idx_incidents_report_origin ON incidents(report_origin);
CREATE UNIQUE INDEX IF NOT EXISTS idx_incidents_unique_auto_eq_branch
  ON incidents(earthquake_event_id, branch)
  WHERE report_origin = 'automatic_earthquake' AND earthquake_event_id IS NOT NULL;

-- 4. NOTIFICATION LOGS
CREATE TABLE IF NOT EXISTS notification_logs (
  id VARCHAR(64) PRIMARY KEY,
  disaster_id VARCHAR(64) NOT NULL,
  disaster_type VARCHAR(32) NOT NULL,
  channel VARCHAR(32) NOT NULL,
  branch VARCHAR(100) NOT NULL,
  recipient_role VARCHAR(100) NOT NULL DEFAULT 'Duty Officer DC Cabang',
  recipient_contact VARCHAR(255) NOT NULL,
  title VARCHAR(255) NOT NULL,
  message TEXT NOT NULL,
  affected_stores_count INT NOT NULL DEFAULT 0,
  affected_stores_sample JSONB,
  ticket_number VARCHAR(64) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'sent',
  delivery_status TEXT NOT NULL DEFAULT 'not_configured',
  delivery_channel TEXT,
  delivery_attempted_at TIMESTAMPTZ,
  delivery_error TEXT,
  sent_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_notif_disaster ON notification_logs(disaster_id, disaster_type);
CREATE INDEX IF NOT EXISTS idx_notif_branch ON notification_logs(branch);
CREATE INDEX IF NOT EXISTS idx_notif_sent_at ON notification_logs(sent_at DESC);

-- 5. REPORT INSTRUCTIONS
CREATE TABLE IF NOT EXISTS report_instructions (
  instruction_id TEXT PRIMARY KEY,
  report_id TEXT NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  instruction_text TEXT NOT NULL,
  author_id TEXT NOT NULL,
  author_name TEXT NOT NULL,
  author_role TEXT NOT NULL CHECK (author_role IN ('gm_ho', 'sm_ho')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  delivery_status TEXT NOT NULL DEFAULT 'not_configured',
  target_roles JSONB NOT NULL DEFAULT '[]'::jsonb,
  delivery_channel TEXT NOT NULL DEFAULT 'wa',
  delivery_log TEXT
);
CREATE INDEX IF NOT EXISTS idx_instructions_report_id ON report_instructions(report_id);
CREATE INDEX IF NOT EXISTS idx_instructions_created_at ON report_instructions(created_at DESC);

-- 6. ESTIMATIONS
CREATE TABLE IF NOT EXISTS estimations (
  id VARCHAR(50) PRIMARY KEY,
  report_id VARCHAR(50) NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  reporter_nik VARCHAR(50) NOT NULL,
  reporter_name VARCHAR(100) NOT NULL,
  tkp_type VARCHAR(20) NOT NULL,
  estimation_type VARCHAR(30) NOT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'submitted',
  approval_notes TEXT,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_estimations_report ON estimations(report_id);

-- 7. REPORT ESTIMATION ROUTES
CREATE TABLE IF NOT EXISTS report_estimation_routes (
  id VARCHAR(64) PRIMARY KEY,
  report_id VARCHAR(64) NOT NULL UNIQUE,
  handler_type VARCHAR(32) NOT NULL,
  target_system VARCHAR(64) NOT NULL,
  routing_status VARCHAR(64) NOT NULL,
  status VARCHAR(64) NOT NULL,
  store_code VARCHAR(64),
  branch_code VARCHAR(64),
  external_reference_id VARCHAR(128),
  notes TEXT,
  work_status VARCHAR(32) DEFAULT 'NOT_READY',
  data_source VARCHAR(64) DEFAULT 'MANUAL',
  estimation_number VARCHAR(128),
  estimated_value NUMERIC,
  completed_at TIMESTAMPTZ,
  external_reference VARCHAR(128),
  estimation_summary TEXT,
  readiness_data JSONB,
  created_by VARCHAR(64) NOT NULL,
  created_by_name VARCHAR(255) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_synced_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_estimation_routes_report ON report_estimation_routes(report_id);
CREATE INDEX IF NOT EXISTS idx_estimation_routes_handler ON report_estimation_routes(handler_type);

-- 8. REPORT PROGRESS UPDATES
CREATE TABLE IF NOT EXISTS report_progress_updates (
  id VARCHAR(64) PRIMARY KEY,
  report_id VARCHAR(64) NOT NULL,
  progress_percentage INT NOT NULL CHECK (progress_percentage >= 0 AND progress_percentage <= 100),
  description TEXT NOT NULL,
  work_status VARCHAR(32) NOT NULL DEFAULT 'IN_PROGRESS',
  notes TEXT,
  created_by VARCHAR(64) NOT NULL,
  created_by_name VARCHAR(255) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_progress_updates_report ON report_progress_updates(report_id);
CREATE INDEX IF NOT EXISTS idx_progress_updates_created_at ON report_progress_updates(created_at);

-- 9. REPORT PROGRESS PHOTOS
CREATE TABLE IF NOT EXISTS report_progress_photos (
  id VARCHAR(64) PRIMARY KEY,
  progress_update_id VARCHAR(64) NOT NULL REFERENCES report_progress_updates(id) ON DELETE CASCADE,
  report_id VARCHAR(64) NOT NULL,
  photo_type VARCHAR(32) NOT NULL CHECK (photo_type IN ('PROGRESS', 'FINAL', 'HANDOVER')),
  original_path TEXT NOT NULL,
  watermarked_path TEXT NOT NULL,
  file_size INT NOT NULL DEFAULT 0,
  mime_type VARCHAR(64) NOT NULL DEFAULT 'image/jpeg',
  uploaded_by VARCHAR(64) NOT NULL,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_progress_photos_update ON report_progress_photos(progress_update_id);
CREATE INDEX IF NOT EXISTS idx_progress_photos_report ON report_progress_photos(report_id);
CREATE INDEX IF NOT EXISTS idx_progress_photos_type ON report_progress_photos(photo_type);

-- 10. ROLE PERMISSIONS
CREATE TABLE IF NOT EXISTS role_permissions (
  id VARCHAR(64) PRIMARY KEY,
  business_role VARCHAR(64) NOT NULL,
  permission_key VARCHAR(64) NOT NULL,
  effect VARCHAR(16) NOT NULL DEFAULT 'ALLOW',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_role_permission UNIQUE (business_role, permission_key)
);
CREATE INDEX IF NOT EXISTS idx_role_permissions_role ON role_permissions(business_role);

-- 11. USER PERMISSION OVERRIDES
CREATE TABLE IF NOT EXISTS user_permission_overrides (
  id VARCHAR(64) PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  permission_key VARCHAR(64) NOT NULL,
  effect VARCHAR(16) NOT NULL DEFAULT 'ALLOW',
  scope_type VARCHAR(32) NOT NULL DEFAULT 'OWN_SCOPE',
  branch_code VARCHAR(64),
  reason TEXT NOT NULL,
  starts_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ,
  granted_by VARCHAR(64),
  revoked_at TIMESTAMPTZ,
  revoked_by VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_user_overrides_user ON user_permission_overrides(user_id);
CREATE INDEX IF NOT EXISTS idx_user_overrides_active ON user_permission_overrides(user_id, permission_key) WHERE revoked_at IS NULL;

-- 12. PERMISSION AUDIT LOGS
CREATE TABLE IF NOT EXISTS permission_audit_logs (
  id VARCHAR(64) PRIMARY KEY,
  actor_user_id VARCHAR(64),
  actor_name VARCHAR(128),
  action VARCHAR(64) NOT NULL,
  target_role VARCHAR(64),
  target_user_id VARCHAR(64),
  permission_key VARCHAR(64) NOT NULL,
  effect VARCHAR(16) NOT NULL,
  scope_type VARCHAR(32),
  branch_code VARCHAR(64),
  reason TEXT,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_perm_audit_user ON permission_audit_logs(target_user_id);
CREATE INDEX IF NOT EXISTS idx_perm_audit_role ON permission_audit_logs(target_role);
CREATE INDEX IF NOT EXISTS idx_perm_audit_created ON permission_audit_logs(created_at DESC);

-- 13. EARTHQUAKE EVENTS
CREATE TABLE IF NOT EXISTS earthquake_events (
  id VARCHAR(128) PRIMARY KEY,
  provider_event_id VARCHAR(128),
  source_primary VARCHAR(32) NOT NULL,
  magnitude NUMERIC(3, 1) NOT NULL,
  depth_km INT NOT NULL,
  latitude NUMERIC(8, 5) NOT NULL,
  longitude NUMERIC(8, 5) NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL,
  title TEXT NOT NULL,
  potensi_tsunami BOOLEAN NOT NULL DEFAULT FALSE,
  potensi_text TEXT,
  felt_area TEXT,
  shakemap_url TEXT,
  priority_radius_km INT NOT NULL,
  monitoring_radius_km INT NOT NULL,
  first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  raw_metadata JSONB DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS idx_eq_events_occurred_at ON earthquake_events(occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_eq_events_source ON earthquake_events(source_primary);
CREATE INDEX IF NOT EXISTS idx_eq_events_coords ON earthquake_events(latitude, longitude);

-- 14. REPORT DISTRIBUTIONS
CREATE TABLE IF NOT EXISTS report_distributions (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  report_id VARCHAR(50) NOT NULL,
  channel VARCHAR(20) NOT NULL,
  recipient VARCHAR(100) NOT NULL,
  status VARCHAR(30) NOT NULL,
  provider_message_id VARCHAR(100),
  attempted_at TIMESTAMPTZ NOT NULL,
  sent_at TIMESTAMPTZ,
  error_message TEXT
);
CREATE INDEX IF NOT EXISTS idx_report_dist_report ON report_distributions(report_id);

-- 15. REPORT COMPLETION APPROVALS
CREATE TABLE IF NOT EXISTS report_completion_approvals (
  id VARCHAR(64) PRIMARY KEY,
  report_id VARCHAR(64) NOT NULL UNIQUE,
  flow_type VARCHAR(32) NOT NULL,
  status VARCHAR(64) NOT NULL,
  pic_role VARCHAR(32) NOT NULL,
  pic_user_id VARCHAR(64),
  pic_user_name VARCHAR(255),
  submitted_at TIMESTAMPTZ,
  submission_notes TEXT,
  coordinator_role VARCHAR(32) NOT NULL,
  coordinator_user_id VARCHAR(64),
  coordinator_user_name VARCHAR(255),
  coordinator_approved_at TIMESTAMPTZ,
  coordinator_notes TEXT,
  manager_role VARCHAR(32) NOT NULL DEFAULT 'bm',
  manager_user_id VARCHAR(64),
  manager_user_name VARCHAR(255),
  manager_approved_at TIMESTAMPTZ,
  manager_notes TEXT,
  rejection_reason TEXT,
  rejected_by_role VARCHAR(32),
  rejected_by_user_id VARCHAR(64),
  rejected_by_user_name VARCHAR(255),
  rejected_at TIMESTAMPTZ,
  branch_code VARCHAR(64) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_comp_appr_report ON report_completion_approvals(report_id);
CREATE INDEX IF NOT EXISTS idx_comp_appr_status ON report_completion_approvals(status);
CREATE INDEX IF NOT EXISTS idx_comp_appr_branch ON report_completion_approvals(branch_code);

-- 16. REPORT COMPLETION APPROVAL HISTORY
CREATE TABLE IF NOT EXISTS report_completion_approval_history (
  id VARCHAR(64) PRIMARY KEY,
  report_id VARCHAR(64) NOT NULL,
  stage VARCHAR(64) NOT NULL,
  action VARCHAR(64) NOT NULL,
  actor_user_id VARCHAR(64) NOT NULL,
  actor_name VARCHAR(255) NOT NULL,
  actor_role VARCHAR(32) NOT NULL,
  branch VARCHAR(64) NOT NULL,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_comp_appr_hist_report ON report_completion_approval_history(report_id);
CREATE INDEX IF NOT EXISTS idx_comp_appr_hist_created ON report_completion_approval_history(created_at);
$sparta_sql_001$;

  INSERT INTO public.sparta_schema_migrations (name, checksum)
  VALUES (v_name, v_checksum);
END
$sparta_mig_001$;

-- ----------------------------------------------------------------------------
-- Migration: 002_earthquake_store_dedup.sql
-- SHA-256  : 7b21d4974fee81683735cc6979d91d459271e3d4af2b8b4fd64431926f66b537
-- ----------------------------------------------------------------------------
DO $sparta_mig_002$
DECLARE
  v_name CONSTANT VARCHAR(255) := '002_earthquake_store_dedup.sql';
  v_checksum CONSTANT VARCHAR(64) := '7b21d4974fee81683735cc6979d91d459271e3d4af2b8b4fd64431926f66b537';
  v_recorded VARCHAR(64);
BEGIN
  SELECT checksum INTO v_recorded
  FROM public.sparta_schema_migrations
  WHERE name = v_name;

  IF v_recorded IS NOT NULL THEN
    IF v_recorded <> v_checksum THEN
      RAISE EXCEPTION 'CHECKSUM_DRIFT on % (recorded=%, expected=%)', v_name, v_recorded, v_checksum;
    END IF;
    RAISE NOTICE '[SKIP] % sudah terpasang (checksum terverifikasi).', v_name;
    RETURN;
  END IF;

  RAISE NOTICE '[APPLY] % ...', v_name;
  EXECUTE $sparta_sql_002$
-- ============================================================================
-- SPARTA SIAGA — 002_earthquake_store_dedup.sql
-- Transition automatic earthquake deduplication from branch-level to store-level.
-- Preserves backward compatibility with legacy branch-level reports.
-- ============================================================================

-- 1. Drop existing branch-level unique constraint if present, replace with non-unique lookup index
DROP INDEX IF EXISTS idx_incidents_unique_auto_eq_branch;

CREATE INDEX IF NOT EXISTS idx_incidents_auto_eq_branch
  ON incidents(earthquake_event_id, branch)
  WHERE report_origin = 'automatic_earthquake' AND earthquake_event_id IS NOT NULL;

-- 2. Create store-level unique index for automatic earthquake reports
-- Ensures (earthquake_event_id, store_id) is strictly unique per event per store
CREATE UNIQUE INDEX IF NOT EXISTS idx_incidents_unique_auto_eq_store
  ON incidents(earthquake_event_id, store_id)
  WHERE report_origin = 'automatic_earthquake' AND earthquake_event_id IS NOT NULL;
$sparta_sql_002$;

  INSERT INTO public.sparta_schema_migrations (name, checksum)
  VALUES (v_name, v_checksum);
END
$sparta_mig_002$;

-- ----------------------------------------------------------------------------
-- Migration: 003_milestone_progression.sql
-- SHA-256  : ea1375fd8320e418f45ad9fb14ca19bd22ff36ed088512bb5bdaf2f113cfa0e4
-- ----------------------------------------------------------------------------
DO $sparta_mig_003$
DECLARE
  v_name CONSTANT VARCHAR(255) := '003_milestone_progression.sql';
  v_checksum CONSTANT VARCHAR(64) := 'ea1375fd8320e418f45ad9fb14ca19bd22ff36ed088512bb5bdaf2f113cfa0e4';
  v_recorded VARCHAR(64);
BEGIN
  SELECT checksum INTO v_recorded
  FROM public.sparta_schema_migrations
  WHERE name = v_name;

  IF v_recorded IS NOT NULL THEN
    IF v_recorded <> v_checksum THEN
      RAISE EXCEPTION 'CHECKSUM_DRIFT on % (recorded=%, expected=%)', v_name, v_recorded, v_checksum;
    END IF;
    RAISE NOTICE '[SKIP] % sudah terpasang (checksum terverifikasi).', v_name;
    RETURN;
  END IF;

  RAISE NOTICE '[APPLY] % ...', v_name;
  EXECUTE $sparta_sql_003$
-- ============================================================================
-- SPARTA SIAGA — 003_milestone_progression.sql
-- Additive schema migration for the 5-stage milestone handling workflow
-- (Ceklis 10%, Estimasi 25%, Approve Proxy 30%, SPK 50%, Serah Terima 100%)
-- Preserves full backward compatibility with legacy reports.
-- ============================================================================

CREATE TABLE IF NOT EXISTS report_milestones (
  id VARCHAR(64) PRIMARY KEY,
  report_id VARCHAR(64) NOT NULL,
  stage_order INT NOT NULL,
  stage_key VARCHAR(32) NOT NULL,
  stage_name VARCHAR(64) NOT NULL,
  target_progress INT NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'NOT_STARTED',
  document_url TEXT,
  document_storage_key TEXT,
  document_original_name VARCHAR(255),
  document_mime_type VARCHAR(64),
  document_file_size INT,
  actor_id VARCHAR(64),
  actor_name VARCHAR(255),
  actor_role VARCHAR(32),
  submitted_at TIMESTAMPTZ,
  notes TEXT,
  proxy_approval_status VARCHAR(64),
  revisions JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(report_id, stage_key)
);

CREATE INDEX IF NOT EXISTS idx_milestones_report ON report_milestones(report_id);
CREATE INDEX IF NOT EXISTS idx_milestones_order ON report_milestones(report_id, stage_order);
$sparta_sql_003$;

  INSERT INTO public.sparta_schema_migrations (name, checksum)
  VALUES (v_name, v_checksum);
END
$sparta_mig_003$;

-- ----------------------------------------------------------------------------
-- Migration: 004_external_ecosystem_api.sql
-- SHA-256  : 013843b2425992147492521bd931eaaa44c59f766b9b3d38e6fa9752fb43a97f
-- ----------------------------------------------------------------------------
DO $sparta_mig_004$
DECLARE
  v_name CONSTANT VARCHAR(255) := '004_external_ecosystem_api.sql';
  v_checksum CONSTANT VARCHAR(64) := '013843b2425992147492521bd931eaaa44c59f766b9b3d38e6fa9752fb43a97f';
  v_recorded VARCHAR(64);
BEGIN
  SELECT checksum INTO v_recorded
  FROM public.sparta_schema_migrations
  WHERE name = v_name;

  IF v_recorded IS NOT NULL THEN
    IF v_recorded <> v_checksum THEN
      RAISE EXCEPTION 'CHECKSUM_DRIFT on % (recorded=%, expected=%)', v_name, v_recorded, v_checksum;
    END IF;
    RAISE NOTICE '[SKIP] % sudah terpasang (checksum terverifikasi).', v_name;
    RETURN;
  END IF;

  RAISE NOTICE '[APPLY] % ...', v_name;
  EXECUTE $sparta_sql_004$
-- ============================================================================
-- SPARTA SIAGA — 004_external_ecosystem_api.sql
-- Additive schema migration for machine-to-machine integration API
-- (SPARTA Maintenance for Toko/BMS & Engineering Support for DC/BES)
-- Preserves full backward compatibility with legacy reports.
-- ============================================================================

CREATE TABLE IF NOT EXISTS integration_api_keys (
  id VARCHAR(64) PRIMARY KEY,
  app_name VARCHAR(64) NOT NULL,
  api_key VARCHAR(128) UNIQUE NOT NULL,
  secret_hash VARCHAR(255) NOT NULL,
  scope VARCHAR(64) NOT NULL DEFAULT 'ALL', -- 'TOKO_ONLY', 'DC_ONLY', 'ALL'
  branch_restriction VARCHAR(64),           -- NULL = National access
  status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',
  rate_limit_per_minute INT NOT NULL DEFAULT 120,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS integration_sync_logs (
  id VARCHAR(64) PRIMARY KEY,
  incident_id VARCHAR(64) NOT NULL,
  external_system VARCHAR(64) NOT NULL,
  external_work_id VARCHAR(128),
  action VARCHAR(64) NOT NULL, -- 'FETCH_LIST', 'FETCH_DETAIL', 'WORK_UPDATE'
  payload JSONB,
  response_status INT NOT NULL DEFAULT 200,
  ip_address VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Additive columns on incidents for external work tracking
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS external_work_id VARCHAR(128);
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS external_system VARCHAR(64);
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS external_work_status VARCHAR(64);
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS external_synced_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_integration_api_keys_lookup ON integration_api_keys(api_key, status);
CREATE INDEX IF NOT EXISTS idx_integration_sync_logs_inc ON integration_sync_logs(incident_id);
CREATE INDEX IF NOT EXISTS idx_incidents_external_work_id ON incidents(external_work_id);
$sparta_sql_004$;

  INSERT INTO public.sparta_schema_migrations (name, checksum)
  VALUES (v_name, v_checksum);
END
$sparta_mig_004$;

-- ----------------------------------------------------------------------------
-- Migration: 005_earthquake_facility_integration.sql
-- SHA-256  : 2d2b4b274ced58da53fed01e7317ae8ab365cc93dcda79a587b41400d902a39d
-- ----------------------------------------------------------------------------
DO $sparta_mig_005$
DECLARE
  v_name CONSTANT VARCHAR(255) := '005_earthquake_facility_integration.sql';
  v_checksum CONSTANT VARCHAR(64) := '2d2b4b274ced58da53fed01e7317ae8ab365cc93dcda79a587b41400d902a39d';
  v_recorded VARCHAR(64);
BEGIN
  SELECT checksum INTO v_recorded
  FROM public.sparta_schema_migrations
  WHERE name = v_name;

  IF v_recorded IS NOT NULL THEN
    IF v_recorded <> v_checksum THEN
      RAISE EXCEPTION 'CHECKSUM_DRIFT on % (recorded=%, expected=%)', v_name, v_recorded, v_checksum;
    END IF;
    RAISE NOTICE '[SKIP] % sudah terpasang (checksum terverifikasi).', v_name;
    RETURN;
  END IF;

  RAISE NOTICE '[APPLY] % ...', v_name;
  EXECUTE $sparta_sql_005$
DO $$
BEGIN
  IF current_database() = 'defaultdb' THEN
    RAISE EXCEPTION 'Refusing migration: direct mutation of staging defaultdb is prohibited';
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS facilities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(32) NOT NULL UNIQUE,
  name VARCHAR(255) NOT NULL,
  initials VARCHAR(32),
  facility_type VARCHAR(32) NOT NULL CHECK (facility_type IN ('DC', 'WAREHOUSE', 'DEPO', 'BULKY', 'STORE_HUB')),
  latitude DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  branch_id VARCHAR(64),
  mapping_verified_at TIMESTAMPTZ,
  mapping_verified_by VARCHAR(64),
  operational_status VARCHAR(24) NOT NULL DEFAULT 'ACTIVE' CHECK (operational_status IN ('ACTIVE', 'INACTIVE')),
  auto_report_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  source_name VARCHAR(128) NOT NULL,
  source_synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT facilities_auto_report_mapping_ck CHECK (
    NOT auto_report_enabled OR (branch_id IS NOT NULL AND mapping_verified_at IS NOT NULL)
  )
);
CREATE INDEX IF NOT EXISTS idx_facilities_type ON facilities(facility_type);
CREATE INDEX IF NOT EXISTS idx_facilities_branch ON facilities(branch_id);
CREATE INDEX IF NOT EXISTS idx_facilities_worker ON facilities(auto_report_enabled, operational_status)
  WHERE auto_report_enabled = TRUE AND operational_status = 'ACTIVE';

CREATE TABLE IF NOT EXISTS facility_import_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_name VARCHAR(128) NOT NULL,
  mode VARCHAR(16) NOT NULL CHECK (mode IN ('PREVIEW', 'APPLY')),
  total_count INTEGER NOT NULL,
  new_count INTEGER NOT NULL,
  changed_count INTEGER NOT NULL,
  unchanged_count INTEGER NOT NULL,
  invalid_count INTEGER NOT NULL,
  invalid_rows JSONB NOT NULL DEFAULT '[]'::jsonb,
  executed_by VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS facility_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  facility_id UUID NOT NULL REFERENCES facilities(id) ON DELETE RESTRICT,
  import_run_id UUID REFERENCES facility_import_runs(id) ON DELETE SET NULL,
  action VARCHAR(32) NOT NULL,
  changed_fields JSONB NOT NULL DEFAULT '{}'::jsonb,
  actor_user_id VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_facility_audit_facility ON facility_audit_logs(facility_id, created_at DESC);

CREATE TABLE IF NOT EXISTS earthquake_source_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  canonical_event_id VARCHAR(128) NOT NULL REFERENCES earthquake_events(id) ON DELETE RESTRICT,
  provider VARCHAR(32) NOT NULL,
  provider_event_id VARCHAR(128) NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL,
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  magnitude NUMERIC(3,1) NOT NULL,
  depth_km NUMERIC(7,2),
  raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(provider, provider_event_id)
);
CREATE INDEX IF NOT EXISTS idx_eq_source_canonical ON earthquake_source_events(canonical_event_id);

ALTER TABLE incidents ALTER COLUMN store_id DROP NOT NULL;
ALTER TABLE incidents ALTER COLUMN store_name DROP NOT NULL;
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS canonical_event_id VARCHAR(128);
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS location_kind VARCHAR(16);
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS location_id VARCHAR(128);
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS location_code_snapshot VARCHAR(64);
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS location_name_snapshot VARCHAR(255);
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS location_type_snapshot VARCHAR(32);
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS latitude_snapshot DOUBLE PRECISION;
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS longitude_snapshot DOUBLE PRECISION;
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS branch_snapshot VARCHAR(64);
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS primary_pic_user_id VARCHAR(64) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS primary_pic_claimed_at TIMESTAMPTZ;

UPDATE incidents
SET canonical_event_id = earthquake_event_id,
    location_kind = 'STORE',
    location_id = store_id,
    location_code_snapshot = COALESCE(location_code_snapshot, store_id),
    location_name_snapshot = COALESCE(location_name_snapshot, store_name),
    location_type_snapshot = COALESCE(location_type_snapshot, 'STORE'),
    branch_snapshot = COALESCE(branch_snapshot, branch)
WHERE earthquake_event_id IS NOT NULL
  AND store_id IS NOT NULL
  AND location_kind IS NULL;

ALTER TABLE incidents DROP CONSTRAINT IF EXISTS incidents_location_identity_ck;
ALTER TABLE incidents ADD CONSTRAINT incidents_location_identity_ck CHECK (
  (location_kind IS NULL AND location_id IS NULL)
  OR (location_kind IN ('STORE', 'FACILITY') AND location_id IS NOT NULL)
) NOT VALID;
ALTER TABLE incidents VALIDATE CONSTRAINT incidents_location_identity_ck;

DROP INDEX IF EXISTS idx_incidents_unique_auto_eq_store;
CREATE UNIQUE INDEX IF NOT EXISTS idx_incidents_unique_earthquake_location
  ON incidents(canonical_event_id, location_kind, location_id)
  WHERE disaster_type = 'earthquake'
    AND canonical_event_id IS NOT NULL
    AND location_kind IS NOT NULL
    AND location_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_incidents_shared_queue
  ON incidents(branch, location_kind, status, created_at)
  WHERE closed_at IS NULL;

CREATE TABLE IF NOT EXISTS earthquake_reconciliation_cases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id TEXT NOT NULL REFERENCES incidents(id) ON DELETE RESTRICT,
  candidate_canonical_event_id VARCHAR(128) REFERENCES earthquake_events(id) ON DELETE RESTRICT,
  candidate_location_kind VARCHAR(16),
  candidate_location_id VARCHAR(128),
  reason VARCHAR(64) NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  status VARCHAR(16) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'RESOLVED', 'DISMISSED')),
  resolved_by VARCHAR(64),
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_reconciliation_open_candidate
  ON earthquake_reconciliation_cases(incident_id, candidate_canonical_event_id, candidate_location_kind, candidate_location_id)
  WHERE status = 'OPEN';

CREATE TABLE IF NOT EXISTS incident_pic_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id TEXT NOT NULL REFERENCES incidents(id) ON DELETE RESTRICT,
  action VARCHAR(16) NOT NULL CHECK (action IN ('CLAIM', 'TRANSFER', 'RELEASE')),
  from_user_id VARCHAR(64),
  to_user_id VARCHAR(64),
  actor_user_id VARCHAR(64) NOT NULL,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_pic_history_incident ON incident_pic_history(incident_id, created_at DESC);

CREATE TABLE IF NOT EXISTS incident_repair_links (
  incident_id TEXT NOT NULL REFERENCES incidents(id) ON DELETE RESTRICT,
  repair_reference_id VARCHAR(128) NOT NULL,
  verified_by VARCHAR(64) NOT NULL,
  verification_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (incident_id, repair_reference_id)
);

CREATE OR REPLACE FUNCTION lock_earthquake_location(
  p_canonical_event_id TEXT,
  p_location_kind TEXT,
  p_location_id TEXT
) RETURNS VOID
LANGUAGE SQL
AS $$
  SELECT pg_advisory_xact_lock(
    hashtextextended(p_canonical_event_id || ':' || p_location_kind || ':' || p_location_id, 0)
  );
$$;
$sparta_sql_005$;

  INSERT INTO public.sparta_schema_migrations (name, checksum)
  VALUES (v_name, v_checksum);
END
$sparta_mig_005$;

-- ----------------------------------------------------------------------------
-- Migration: 006_facility_incident_nullable_legacy_fields.sql
-- SHA-256  : b7da083c39306c74e6b94f83faac9b1ee1451fe75ee66b661dcd45637a77bd47
-- ----------------------------------------------------------------------------
DO $sparta_mig_006$
DECLARE
  v_name CONSTANT VARCHAR(255) := '006_facility_incident_nullable_legacy_fields.sql';
  v_checksum CONSTANT VARCHAR(64) := 'b7da083c39306c74e6b94f83faac9b1ee1451fe75ee66b661dcd45637a77bd47';
  v_recorded VARCHAR(64);
BEGIN
  SELECT checksum INTO v_recorded
  FROM public.sparta_schema_migrations
  WHERE name = v_name;

  IF v_recorded IS NOT NULL THEN
    IF v_recorded <> v_checksum THEN
      RAISE EXCEPTION 'CHECKSUM_DRIFT on % (recorded=%, expected=%)', v_name, v_recorded, v_checksum;
    END IF;
    RAISE NOTICE '[SKIP] % sudah terpasang (checksum terverifikasi).', v_name;
    RETURN;
  END IF;

  RAISE NOTICE '[APPLY] % ...', v_name;
  EXECUTE $sparta_sql_006$
DO $$
BEGIN
  IF current_database() = 'defaultdb' THEN
    RAISE EXCEPTION 'Refusing migration: direct mutation of staging defaultdb is prohibited';
  END IF;
END $$;

ALTER TABLE incidents ALTER COLUMN location_city DROP NOT NULL;
$sparta_sql_006$;

  INSERT INTO public.sparta_schema_migrations (name, checksum)
  VALUES (v_name, v_checksum);
END
$sparta_mig_006$;

-- ----------------------------------------------------------------------------
-- Migration: 007_notification_event_summary.sql
-- SHA-256  : 849ef521c80eee236f5f10c1007a0b71a7b8334145de115155f8e2fbd91190ed
-- ----------------------------------------------------------------------------
DO $sparta_mig_007$
DECLARE
  v_name CONSTANT VARCHAR(255) := '007_notification_event_summary.sql';
  v_checksum CONSTANT VARCHAR(64) := '849ef521c80eee236f5f10c1007a0b71a7b8334145de115155f8e2fbd91190ed';
  v_recorded VARCHAR(64);
BEGIN
  SELECT checksum INTO v_recorded
  FROM public.sparta_schema_migrations
  WHERE name = v_name;

  IF v_recorded IS NOT NULL THEN
    IF v_recorded <> v_checksum THEN
      RAISE EXCEPTION 'CHECKSUM_DRIFT on % (recorded=%, expected=%)', v_name, v_recorded, v_checksum;
    END IF;
    RAISE NOTICE '[SKIP] % sudah terpasang (checksum terverifikasi).', v_name;
    RETURN;
  END IF;

  RAISE NOTICE '[APPLY] % ...', v_name;
  EXECUTE $sparta_sql_007$
DO $$
BEGIN
  IF current_database() = 'defaultdb' THEN
    RAISE EXCEPTION 'Refusing migration: direct mutation of staging defaultdb is prohibited';
  END IF;
END $$;

ALTER TABLE notification_logs ADD COLUMN IF NOT EXISTS canonical_event_id VARCHAR(128);
ALTER TABLE notification_logs ADD COLUMN IF NOT EXISTS recipient_group VARCHAR(32);
ALTER TABLE notification_logs ADD COLUMN IF NOT EXISTS notification_category VARCHAR(32);

CREATE UNIQUE INDEX IF NOT EXISTS idx_notification_event_branch_group
  ON notification_logs(canonical_event_id, branch, recipient_group, notification_category)
  WHERE canonical_event_id IS NOT NULL
    AND recipient_group IS NOT NULL
    AND notification_category IS NOT NULL;
$sparta_sql_007$;

  INSERT INTO public.sparta_schema_migrations (name, checksum)
  VALUES (v_name, v_checksum);
END
$sparta_mig_007$;

-- ----------------------------------------------------------------------------
-- Migration: 008_phase2_operational_audit.sql
-- SHA-256  : 1e356367a0c0d0fc252df4a19e8b30572bc2d55e8d10ab8052f6a23268f482d7
-- ----------------------------------------------------------------------------
DO $sparta_mig_008$
DECLARE
  v_name CONSTANT VARCHAR(255) := '008_phase2_operational_audit.sql';
  v_checksum CONSTANT VARCHAR(64) := '1e356367a0c0d0fc252df4a19e8b30572bc2d55e8d10ab8052f6a23268f482d7';
  v_recorded VARCHAR(64);
BEGIN
  SELECT checksum INTO v_recorded
  FROM public.sparta_schema_migrations
  WHERE name = v_name;

  IF v_recorded IS NOT NULL THEN
    IF v_recorded <> v_checksum THEN
      RAISE EXCEPTION 'CHECKSUM_DRIFT on % (recorded=%, expected=%)', v_name, v_recorded, v_checksum;
    END IF;
    RAISE NOTICE '[SKIP] % sudah terpasang (checksum terverifikasi).', v_name;
    RETURN;
  END IF;

  RAISE NOTICE '[APPLY] % ...', v_name;
  EXECUTE $sparta_sql_008$
DO $$
BEGIN
  IF current_database() = 'defaultdb' THEN
    RAISE EXCEPTION 'Refusing migration: direct mutation of staging defaultdb is prohibited';
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS earthquake_reconciliation_audit (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id UUID NOT NULL REFERENCES earthquake_reconciliation_cases(id) ON DELETE RESTRICT,
  incident_id TEXT NOT NULL REFERENCES incidents(id) ON DELETE RESTRICT,
  action VARCHAR(16) NOT NULL CHECK (action IN ('LINK', 'DISMISS')),
  previous_identity JSONB NOT NULL,
  resulting_identity JSONB NOT NULL,
  actor_user_id VARCHAR(64) NOT NULL,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_reconciliation_audit_case
  ON earthquake_reconciliation_audit(case_id, created_at DESC);

CREATE TABLE IF NOT EXISTS incident_repair_link_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id TEXT NOT NULL REFERENCES incidents(id) ON DELETE RESTRICT,
  repair_reference_id VARCHAR(128) NOT NULL,
  action VARCHAR(16) NOT NULL CHECK (action IN ('LINK', 'UNLINK')),
  actor_user_id VARCHAR(64) NOT NULL,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_repair_link_history_incident
  ON incident_repair_link_history(incident_id, created_at DESC);
$sparta_sql_008$;

  INSERT INTO public.sparta_schema_migrations (name, checksum)
  VALUES (v_name, v_checksum);
END
$sparta_mig_008$;

-- ----------------------------------------------------------------------------
-- Migration: 009_notification_acknowledgment.sql
-- SHA-256  : 96e0f03a87afd30d0fed59f5022e2f77d500f3e68861c6ae669debde9fd6e1ae
-- ----------------------------------------------------------------------------
DO $sparta_mig_009$
DECLARE
  v_name CONSTANT VARCHAR(255) := '009_notification_acknowledgment.sql';
  v_checksum CONSTANT VARCHAR(64) := '96e0f03a87afd30d0fed59f5022e2f77d500f3e68861c6ae669debde9fd6e1ae';
  v_recorded VARCHAR(64);
BEGIN
  SELECT checksum INTO v_recorded
  FROM public.sparta_schema_migrations
  WHERE name = v_name;

  IF v_recorded IS NOT NULL THEN
    IF v_recorded <> v_checksum THEN
      RAISE EXCEPTION 'CHECKSUM_DRIFT on % (recorded=%, expected=%)', v_name, v_recorded, v_checksum;
    END IF;
    RAISE NOTICE '[SKIP] % sudah terpasang (checksum terverifikasi).', v_name;
    RETURN;
  END IF;

  RAISE NOTICE '[APPLY] % ...', v_name;
  EXECUTE $sparta_sql_009$
DO $$
BEGIN
  IF current_database() = 'defaultdb' THEN
    RAISE EXCEPTION 'Refusing migration: direct mutation of staging defaultdb is prohibited';
  END IF;
END $$;

ALTER TABLE notification_logs
  ADD COLUMN IF NOT EXISTS acknowledged_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS acknowledged_by VARCHAR(100),
  ADD COLUMN IF NOT EXISTS acknowledgment_notes TEXT;
$sparta_sql_009$;

  INSERT INTO public.sparta_schema_migrations (name, checksum)
  VALUES (v_name, v_checksum);
END
$sparta_mig_009$;

-- ----------------------------------------------------------------------------
-- Migration: 010_notification_resolution.sql
-- SHA-256  : 88710d8ac1d2d85ddd0e2549d10de2564293a784194eabd972796711a40d25a9
-- ----------------------------------------------------------------------------
DO $sparta_mig_010$
DECLARE
  v_name CONSTANT VARCHAR(255) := '010_notification_resolution.sql';
  v_checksum CONSTANT VARCHAR(64) := '88710d8ac1d2d85ddd0e2549d10de2564293a784194eabd972796711a40d25a9';
  v_recorded VARCHAR(64);
BEGIN
  SELECT checksum INTO v_recorded
  FROM public.sparta_schema_migrations
  WHERE name = v_name;

  IF v_recorded IS NOT NULL THEN
    IF v_recorded <> v_checksum THEN
      RAISE EXCEPTION 'CHECKSUM_DRIFT on % (recorded=%, expected=%)', v_name, v_recorded, v_checksum;
    END IF;
    RAISE NOTICE '[SKIP] % sudah terpasang (checksum terverifikasi).', v_name;
    RETURN;
  END IF;

  RAISE NOTICE '[APPLY] % ...', v_name;
  EXECUTE $sparta_sql_010$
DO $$
BEGIN
  IF current_database() = 'defaultdb' THEN
    RAISE EXCEPTION 'Refusing migration: direct mutation of staging defaultdb is prohibited';
  END IF;
END $$;

ALTER TABLE notification_logs
  ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS resolved_by VARCHAR(100),
  ADD COLUMN IF NOT EXISTS resolution_notes TEXT,
  ADD COLUMN IF NOT EXISTS store_verifications JSONB DEFAULT '{}'::jsonb;
$sparta_sql_010$;

  INSERT INTO public.sparta_schema_migrations (name, checksum)
  VALUES (v_name, v_checksum);
END
$sparta_mig_010$;

-- ----------------------------------------------------------------------------
-- Migration: 011_incident_pic_history_auto_assign.sql
-- SHA-256  : a0391cb6d754b5111f7db949b46b6fa822c4d3994c4ff7b10cdfb5a811d636cc
-- ----------------------------------------------------------------------------
DO $sparta_mig_011$
DECLARE
  v_name CONSTANT VARCHAR(255) := '011_incident_pic_history_auto_assign.sql';
  v_checksum CONSTANT VARCHAR(64) := 'a0391cb6d754b5111f7db949b46b6fa822c4d3994c4ff7b10cdfb5a811d636cc';
  v_recorded VARCHAR(64);
BEGIN
  SELECT checksum INTO v_recorded
  FROM public.sparta_schema_migrations
  WHERE name = v_name;

  IF v_recorded IS NOT NULL THEN
    IF v_recorded <> v_checksum THEN
      RAISE EXCEPTION 'CHECKSUM_DRIFT on % (recorded=%, expected=%)', v_name, v_recorded, v_checksum;
    END IF;
    RAISE NOTICE '[SKIP] % sudah terpasang (checksum terverifikasi).', v_name;
    RETURN;
  END IF;

  RAISE NOTICE '[APPLY] % ...', v_name;
  EXECUTE $sparta_sql_011$
DO $$
BEGIN
  IF current_database() = 'defaultdb' THEN
    RAISE EXCEPTION 'Refusing migration: direct mutation of staging defaultdb is prohibited';
  END IF;
END $$;

ALTER TABLE incident_pic_history DROP CONSTRAINT IF EXISTS incident_pic_history_action_check;
ALTER TABLE incident_pic_history ADD CONSTRAINT incident_pic_history_action_check
  CHECK (action IN ('CLAIM', 'ASSIGN', 'TRANSFER', 'RELEASE', 'AUTO_ASSIGN'));
$sparta_sql_011$;

  INSERT INTO public.sparta_schema_migrations (name, checksum)
  VALUES (v_name, v_checksum);
END
$sparta_mig_011$;

-- ----------------------------------------------------------------------------
-- Migration: 012_nullable_system_admin_fields.sql
-- SHA-256  : 3eda5c3f76a6693079f521b805730884825568a26380f07fa7b0e20b211fc6ec
-- ----------------------------------------------------------------------------
DO $sparta_mig_012$
DECLARE
  v_name CONSTANT VARCHAR(255) := '012_nullable_system_admin_fields.sql';
  v_checksum CONSTANT VARCHAR(64) := '3eda5c3f76a6693079f521b805730884825568a26380f07fa7b0e20b211fc6ec';
  v_recorded VARCHAR(64);
BEGIN
  SELECT checksum INTO v_recorded
  FROM public.sparta_schema_migrations
  WHERE name = v_name;

  IF v_recorded IS NOT NULL THEN
    IF v_recorded <> v_checksum THEN
      RAISE EXCEPTION 'CHECKSUM_DRIFT on % (recorded=%, expected=%)', v_name, v_recorded, v_checksum;
    END IF;
    RAISE NOTICE '[SKIP] % sudah terpasang (checksum terverifikasi).', v_name;
    RETURN;
  END IF;

  RAISE NOTICE '[APPLY] % ...', v_name;
  EXECUTE $sparta_sql_012$
-- Allow System Administrator to have no business role or scope.
-- Administrative permissions are determined by system_role = 'ADMIN'.

ALTER TABLE public.users
    ALTER COLUMN business_role DROP NOT NULL,
    ALTER COLUMN scope DROP NOT NULL;
$sparta_sql_012$;

  INSERT INTO public.sparta_schema_migrations (name, checksum)
  VALUES (v_name, v_checksum);
END
$sparta_mig_012$;

-- ----------------------------------------------------------------------------
-- Migration: 013_user_sessions_and_token_version.sql
-- SHA-256  : 05d3dc3760da4f76fd2c683fddb2f39550bbbeaaabfdbcbb3170ed2ac894024a
-- ----------------------------------------------------------------------------
DO $sparta_mig_013$
DECLARE
  v_name CONSTANT VARCHAR(255) := '013_user_sessions_and_token_version.sql';
  v_checksum CONSTANT VARCHAR(64) := '05d3dc3760da4f76fd2c683fddb2f39550bbbeaaabfdbcbb3170ed2ac894024a';
  v_recorded VARCHAR(64);
BEGIN
  SELECT checksum INTO v_recorded
  FROM public.sparta_schema_migrations
  WHERE name = v_name;

  IF v_recorded IS NOT NULL THEN
    IF v_recorded <> v_checksum THEN
      RAISE EXCEPTION 'CHECKSUM_DRIFT on % (recorded=%, expected=%)', v_name, v_recorded, v_checksum;
    END IF;
    RAISE NOTICE '[SKIP] % sudah terpasang (checksum terverifikasi).', v_name;
    RETURN;
  END IF;

  RAISE NOTICE '[APPLY] % ...', v_name;
  EXECUTE $sparta_sql_013$
-- ============================================================================
-- SPARTA SIAGA — 013_user_sessions_and_token_version.sql
-- Add token_version column to users table and create user_sessions table
-- for persistent multi-device authentication with grace-period rotation.
-- ============================================================================

-- 1. Ensure token_version on users table for global multi-device revocation
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS token_version INTEGER DEFAULT 1;

-- 2. Ensure user_sessions table for per-device persistent sessions
CREATE TABLE IF NOT EXISTS public.user_sessions (
    id VARCHAR(64) PRIMARY KEY,
    user_id VARCHAR(64) NOT NULL,
    refresh_token_hash VARCHAR(64) NOT NULL UNIQUE,
    previous_refresh_token_hash VARCHAR(64),
    previous_token_expires_at TIMESTAMPTZ,
    device_type VARCHAR(32) DEFAULT 'unknown',
    user_agent TEXT,
    ip_address VARCHAR(64),
    token_version INTEGER DEFAULT 1,
    is_revoked BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    last_used_at TIMESTAMPTZ DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL
);

-- 3. Idempotently ensure columns if table pre-existed
ALTER TABLE public.user_sessions ADD COLUMN IF NOT EXISTS previous_refresh_token_hash VARCHAR(64);
ALTER TABLE public.user_sessions ADD COLUMN IF NOT EXISTS previous_token_expires_at TIMESTAMPTZ;

-- 4. Essential lookup and expiration indexes
CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON public.user_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_user_sessions_hash ON public.user_sessions(refresh_token_hash);
CREATE INDEX IF NOT EXISTS idx_user_sessions_prev_hash ON public.user_sessions(previous_refresh_token_hash);
CREATE INDEX IF NOT EXISTS idx_user_sessions_expires ON public.user_sessions(expires_at);
$sparta_sql_013$;

  INSERT INTO public.sparta_schema_migrations (name, checksum)
  VALUES (v_name, v_checksum);
END
$sparta_mig_013$;

-- ----------------------------------------------------------------------------
-- Migration: 014_system_settings_and_testing_mode.sql
-- SHA-256  : 31940807cb82ee70e0aeda89092ef40626da01a50aa6d749b415029d972fe47b
-- ----------------------------------------------------------------------------
DO $sparta_mig_014$
DECLARE
  v_name CONSTANT VARCHAR(255) := '014_system_settings_and_testing_mode.sql';
  v_checksum CONSTANT VARCHAR(64) := '31940807cb82ee70e0aeda89092ef40626da01a50aa6d749b415029d972fe47b';
  v_recorded VARCHAR(64);
BEGIN
  SELECT checksum INTO v_recorded
  FROM public.sparta_schema_migrations
  WHERE name = v_name;

  IF v_recorded IS NOT NULL THEN
    IF v_recorded <> v_checksum THEN
      RAISE EXCEPTION 'CHECKSUM_DRIFT on % (recorded=%, expected=%)', v_name, v_recorded, v_checksum;
    END IF;
    RAISE NOTICE '[SKIP] % sudah terpasang (checksum terverifikasi).', v_name;
    RETURN;
  END IF;

  RAISE NOTICE '[APPLY] % ...', v_name;
  EXECUTE $sparta_sql_014$
-- ============================================================================
-- SPARTA SIAGA — 014_system_settings_and_testing_mode.sql
-- System settings, testing mode toggle state, and system audit logs.
-- ============================================================================

-- 1. SYSTEM SETTINGS
CREATE TABLE IF NOT EXISTS system_settings (
  key VARCHAR(64) PRIMARY KEY,
  value JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by VARCHAR(64)
);

-- Seed default testing_mode to OFF (production safe)
INSERT INTO system_settings (key, value, updated_at, updated_by)
VALUES ('testing_mode', '{"enabled": false}'::jsonb, NOW(), 'SYSTEM')
ON CONFLICT (key) DO NOTHING;

-- 2. SYSTEM AUDIT LOGS
CREATE TABLE IF NOT EXISTS system_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  action VARCHAR(64) NOT NULL,
  target VARCHAR(64) NOT NULL,
  details JSONB,
  actor_user_id VARCHAR(64) NOT NULL,
  actor_name VARCHAR(128),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_system_audit_action ON system_audit_logs(action);
CREATE INDEX IF NOT EXISTS idx_system_audit_created ON system_audit_logs(created_at DESC);
$sparta_sql_014$;

  INSERT INTO public.sparta_schema_migrations (name, checksum)
  VALUES (v_name, v_checksum);
END
$sparta_mig_014$;

-- Preflight kompatibilitas tabel report_approval_outbox (sebelum migration 015)
-- Mengikuti logika verifyReportApprovalOutboxCompatibility di scripts/migrate-production.mjs:
--   * Pada database baru/kosong (tabel belum ada) -> lolos aman dan dibuat oleh migration 015.
--   * Jika tabel sudah ada -> wajib memiliki 21 kolom, PK(id), dan UNIQUE(report_id).
DO $sparta_preflight_015$
DECLARE
  v_applied BOOLEAN;
  v_missing TEXT[];
  v_mismatches TEXT[];
  v_has_pk BOOLEAN;
  v_has_uq BOOLEAN;
  v_req RECORD;
  v_udt TEXT;
  v_dtype TEXT;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM public.sparta_schema_migrations
    WHERE name = '015_report_approval_outbox.sql'
  ) INTO v_applied;

  IF v_applied THEN
    RETURN;
  END IF;

  IF to_regclass('public.report_approval_outbox') IS NULL THEN
    RAISE NOTICE '[Preflight 015] Table report_approval_outbox belum ada (DB baru/kosong); akan dibuat oleh migration 015.';
    RETURN;
  END IF;

  v_missing := ARRAY[]::TEXT[];
  v_mismatches := ARRAY[]::TEXT[];

  FOR v_req IN
    SELECT *
    FROM (VALUES
      ('id', ARRAY['varchar','text']),
      ('report_id', ARRAY['text','varchar']),
      ('decision', ARRAY['varchar','text']),
      ('outcome_status', ARRAY['varchar','text']),
      ('disaster_type', ARRAY['varchar','text']),
      ('report_origin', ARRAY['varchar','text']),
      ('branch', ARRAY['varchar','text']),
      ('store_id', ARRAY['varchar','text']),
      ('store_name', ARRAY['varchar','text']),
      ('location_city', ARRAY['varchar','text']),
      ('decided_by_user_id', ARRAY['varchar','text']),
      ('decided_by_name', ARRAY['varchar','text']),
      ('decided_by_role', ARRAY['varchar','text']),
      ('decided_at', ARRAY['varchar','text']),
      ('decision_notes', ARRAY['text','varchar']),
      ('condition', ARRAY['varchar','text']),
      ('evidence_count', ARRAY['int4','int8','int2','integer']),
      ('published_to_ho', ARRAY['bool','boolean']),
      ('payload', ARRAY['jsonb','json']),
      ('processed_at', ARRAY['timestamptz','timestamp']),
      ('created_at', ARRAY['timestamptz','timestamp'])
    ) AS req(col_name, acceptable_udts)
  LOOP
    SELECT LOWER(c.udt_name), LOWER(c.data_type)
    INTO v_udt, v_dtype
    FROM information_schema.columns c
    WHERE c.table_schema = 'public'
      AND c.table_name = 'report_approval_outbox'
      AND LOWER(c.column_name) = v_req.col_name
    LIMIT 1;

    IF v_udt IS NULL THEN
      v_missing := array_append(v_missing, v_req.col_name);
    ELSIF NOT EXISTS (
      SELECT 1
      FROM unnest(v_req.acceptable_udts) AS a(acc)
      WHERE v_udt = a.acc OR v_dtype LIKE '%' || a.acc || '%'
    ) THEN
      v_mismatches := array_append(v_mismatches, format('%s (%s/%s)', v_req.col_name, v_udt, v_dtype));
    END IF;
  END LOOP;

  IF array_length(v_missing, 1) IS NOT NULL THEN
    RAISE EXCEPTION 'PREFLIGHT_015_ERROR: Kolom hilang pada report_approval_outbox: %', array_to_string(v_missing, ', ');
  END IF;

  IF array_length(v_mismatches, 1) IS NOT NULL THEN
    RAISE EXCEPTION 'PREFLIGHT_015_ERROR: Tipe kolom tidak cocok pada report_approval_outbox: %', array_to_string(v_mismatches, ', ');
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kcu
      ON tc.constraint_name = kcu.constraint_name
      AND tc.table_schema = kcu.table_schema
    WHERE tc.table_schema = 'public'
      AND tc.table_name = 'report_approval_outbox'
      AND tc.constraint_type = 'PRIMARY KEY'
      AND LOWER(kcu.column_name) = 'id'
  ) INTO v_has_pk;

  IF NOT v_has_pk THEN
    RAISE EXCEPTION 'PREFLIGHT_015_ERROR: PRIMARY KEY (id) pada report_approval_outbox tidak ditemukan.';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kcu
      ON tc.constraint_name = kcu.constraint_name
      AND tc.table_schema = kcu.table_schema
    WHERE tc.table_schema = 'public'
      AND tc.table_name = 'report_approval_outbox'
      AND tc.constraint_type = 'UNIQUE'
      AND LOWER(kcu.column_name) = 'report_id'
  ) OR EXISTS (
    SELECT 1
    FROM pg_indexes
    WHERE schemaname = 'public'
      AND tablename = 'report_approval_outbox'
      AND indexdef ILIKE '%UNIQUE%'
      AND indexdef ILIKE '%(report_id)%'
  ) INTO v_has_uq;

  IF NOT v_has_uq THEN
    RAISE EXCEPTION 'PREFLIGHT_015_ERROR: UNIQUE constraint atau unique index pada report_id tidak ditemukan.';
  END IF;

  RAISE NOTICE '[Preflight 015] Struktur report_approval_outbox yang sudah ada dinyatakan kompatibel.';
END
$sparta_preflight_015$;

-- ----------------------------------------------------------------------------
-- Migration: 015_report_approval_outbox.sql
-- SHA-256  : 0de85b4388272ae65f6a222f40db2b1b92d090dcff4b576c2d2c2100ccf237ac
-- ----------------------------------------------------------------------------
DO $sparta_mig_015$
DECLARE
  v_name CONSTANT VARCHAR(255) := '015_report_approval_outbox.sql';
  v_checksum CONSTANT VARCHAR(64) := '0de85b4388272ae65f6a222f40db2b1b92d090dcff4b576c2d2c2100ccf237ac';
  v_recorded VARCHAR(64);
BEGIN
  SELECT checksum INTO v_recorded
  FROM public.sparta_schema_migrations
  WHERE name = v_name;

  IF v_recorded IS NOT NULL THEN
    IF v_recorded <> v_checksum THEN
      RAISE EXCEPTION 'CHECKSUM_DRIFT on % (recorded=%, expected=%)', v_name, v_recorded, v_checksum;
    END IF;
    RAISE NOTICE '[SKIP] % sudah terpasang (checksum terverifikasi).', v_name;
    RETURN;
  END IF;

  RAISE NOTICE '[APPLY] % ...', v_name;
  EXECUTE $sparta_sql_015$
DO $$
BEGIN
  IF current_database() = 'defaultdb' THEN
    RAISE EXCEPTION 'Refusing migration: direct mutation of staging defaultdb is prohibited';
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS report_approval_outbox (
  id VARCHAR(128) PRIMARY KEY,
  report_id TEXT NOT NULL,
  decision VARCHAR(32) NOT NULL CHECK (decision IN ('approved', 'safe')),
  outcome_status VARCHAR(64) NOT NULL,
  disaster_type VARCHAR(64) NOT NULL,
  report_origin VARCHAR(64),
  branch VARCHAR(64) NOT NULL,
  store_id VARCHAR(64),
  store_name VARCHAR(255),
  location_city VARCHAR(128),
  decided_by_user_id VARCHAR(64) NOT NULL,
  decided_by_name VARCHAR(255) NOT NULL,
  decided_by_role VARCHAR(64) NOT NULL,
  decided_at VARCHAR(64) NOT NULL,
  decision_notes TEXT,
  condition VARCHAR(32) NOT NULL,
  evidence_count INTEGER NOT NULL DEFAULT 0,
  published_to_ho BOOLEAN NOT NULL DEFAULT TRUE,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  processed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_report_approval_outbox_report UNIQUE(report_id)
);

ALTER TABLE report_approval_outbox DROP CONSTRAINT IF EXISTS report_approval_outbox_report_id_fkey;

CREATE INDEX IF NOT EXISTS idx_approval_outbox_unprocessed
  ON report_approval_outbox(created_at)
  WHERE processed_at IS NULL;
$sparta_sql_015$;

  INSERT INTO public.sparta_schema_migrations (name, checksum)
  VALUES (v_name, v_checksum);
END
$sparta_mig_015$;

-- ----------------------------------------------------------------------------
-- Migration: 016_session_concurrency_and_token_encryption.sql
-- SHA-256  : 2fe1f9271485e5b614c559531d500a983cdd8f82d5fa3ab5f493a29f4eb83651
-- ----------------------------------------------------------------------------
DO $sparta_mig_016$
DECLARE
  v_name CONSTANT VARCHAR(255) := '016_session_concurrency_and_token_encryption.sql';
  v_checksum CONSTANT VARCHAR(64) := '2fe1f9271485e5b614c559531d500a983cdd8f82d5fa3ab5f493a29f4eb83651';
  v_recorded VARCHAR(64);
BEGIN
  SELECT checksum INTO v_recorded
  FROM public.sparta_schema_migrations
  WHERE name = v_name;

  IF v_recorded IS NOT NULL THEN
    IF v_recorded <> v_checksum THEN
      RAISE EXCEPTION 'CHECKSUM_DRIFT on % (recorded=%, expected=%)', v_name, v_recorded, v_checksum;
    END IF;
    RAISE NOTICE '[SKIP] % sudah terpasang (checksum terverifikasi).', v_name;
    RETURN;
  END IF;

  RAISE NOTICE '[APPLY] % ...', v_name;
  EXECUTE $sparta_sql_016$
-- Migration 016: Session Concurrency Protection & Current Token Encryption
-- Purpose: Store encrypted active refresh token to allow safe concurrent grace-period rotation
-- without overwriting client cookies with stale/expired tokens.

ALTER TABLE user_sessions ADD COLUMN IF NOT EXISTS current_token_encrypted TEXT;

-- Composite index to accelerate concurrent rotation and grace-period lookups
CREATE INDEX IF NOT EXISTS idx_user_sessions_prev_token_grace
  ON user_sessions (previous_refresh_token_hash, previous_token_expires_at);

CREATE INDEX IF NOT EXISTS idx_user_sessions_active_lookup
  ON user_sessions (refresh_token_hash, is_revoked, expires_at);
$sparta_sql_016$;

  INSERT INTO public.sparta_schema_migrations (name, checksum)
  VALUES (v_name, v_checksum);
END
$sparta_mig_016$;

-- ----------------------------------------------------------------------------
-- Migration: 017_earthquake_shakemaps_and_facility_intensities.sql
-- SHA-256  : 9625163ac23b72d05d7f5a2174111d8ab6d58b1c648ea54995ca334daff799eb
-- ----------------------------------------------------------------------------
DO $sparta_mig_017$
DECLARE
  v_name CONSTANT VARCHAR(255) := '017_earthquake_shakemaps_and_facility_intensities.sql';
  v_checksum CONSTANT VARCHAR(64) := '9625163ac23b72d05d7f5a2174111d8ab6d58b1c648ea54995ca334daff799eb';
  v_recorded VARCHAR(64);
BEGIN
  SELECT checksum INTO v_recorded
  FROM public.sparta_schema_migrations
  WHERE name = v_name;

  IF v_recorded IS NOT NULL THEN
    IF v_recorded <> v_checksum THEN
      RAISE EXCEPTION 'CHECKSUM_DRIFT on % (recorded=%, expected=%)', v_name, v_recorded, v_checksum;
    END IF;
    RAISE NOTICE '[SKIP] % sudah terpasang (checksum terverifikasi).', v_name;
    RETURN;
  END IF;

  RAISE NOTICE '[APPLY] % ...', v_name;
  EXECUTE $sparta_sql_017$
-- Migration 017: Earthquake ShakeMaps and Facility Intensities
-- Purpose: Support Earthquake Intensity Two-Stage Pipeline (ShakeMap CovJSON/Grid ingestion & facility evaluation)
-- Safety: Additive only, no destructive alterations to existing tables.

CREATE TABLE IF NOT EXISTS earthquake_shakemaps (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    canonical_event_id VARCHAR(128) NOT NULL,
    source_provider VARCHAR(32) NOT NULL, -- 'USGS' | 'BMKG'
    version_number INTEGER NOT NULL DEFAULT 1,
    product_type VARCHAR(32) NOT NULL DEFAULT 'covjson', -- 'covjson' | 'grid_xml'
    grid_bounds_x_min DOUBLE PRECISION NOT NULL,
    grid_bounds_x_max DOUBLE PRECISION NOT NULL,
    grid_bounds_y_min DOUBLE PRECISION NOT NULL,
    grid_bounds_y_max DOUBLE PRECISION NOT NULL,
    grid_num_x INTEGER NOT NULL,
    grid_num_y INTEGER NOT NULL,
    max_mmi DOUBLE PRECISION NOT NULL,
    checksum_sha256 VARCHAR(64) NOT NULL,
    storage_path VARCHAR(255),
    raw_payload JSONB,
    evaluation_status VARCHAR(32) NOT NULL DEFAULT 'PENDING', -- 'PENDING', 'PROCESSING', 'COMPLETED', 'FAILED'
    received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    evaluated_at TIMESTAMPTZ,
    error_message TEXT,
    CONSTRAINT uq_earthquake_shakemaps_version UNIQUE (canonical_event_id, source_provider, version_number)
);

CREATE INDEX IF NOT EXISTS idx_shakemaps_canonical_event ON earthquake_shakemaps(canonical_event_id);
CREATE INDEX IF NOT EXISTS idx_shakemaps_evaluation_status ON earthquake_shakemaps(evaluation_status);

CREATE TABLE IF NOT EXISTS earthquake_facility_intensities (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    shakemap_id UUID NOT NULL REFERENCES earthquake_shakemaps(id) ON DELETE CASCADE,
    canonical_event_id VARCHAR(128) NOT NULL,
    facility_kind VARCHAR(16) NOT NULL, -- 'STORE' | 'FACILITY'
    facility_id VARCHAR(64) NOT NULL,
    facility_code VARCHAR(32) NOT NULL,
    facility_name VARCHAR(255),
    branch VARCHAR(64) NOT NULL,
    latitude DOUBLE PRECISION NOT NULL,
    longitude DOUBLE PRECISION NOT NULL,
    distance_km DOUBLE PRECISION NOT NULL,
    mmi_raw DOUBLE PRECISION, -- Full precision unrounded float (null if outside coverage)
    mmi_rounded NUMERIC(4, 2), -- 2 decimal places for UI display
    mmi_roman VARCHAR(8) NOT NULL,
    decision_policy VARCHAR(32) NOT NULL, -- 'CANDIDATE_AUTO_REPORT', 'NOTIFICATION_ONLY', 'UNKNOWN'
    discrepancy_vs_radius VARCHAR(32) NOT NULL, -- 'CONCORDANT_HIGH_RISK', 'CONCORDANT_LOW_RISK', 'RADIUS_OVERPREDICTION_VS_MMI', 'RADIUS_UNDERPREDICTION_VS_MMI', 'OUT_OF_SHAKEMAP_COVERAGE'
    shakemap_version INTEGER NOT NULL DEFAULT 1,
    incident_id VARCHAR(64) REFERENCES incidents(id) ON DELETE SET NULL,
    notes TEXT,
    evaluated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_shakemap_facility_version UNIQUE (shakemap_id, facility_kind, facility_id, shakemap_version)
);

CREATE INDEX IF NOT EXISTS idx_facility_intensities_event_branch ON earthquake_facility_intensities(canonical_event_id, branch);
CREATE INDEX IF NOT EXISTS idx_facility_intensities_decision ON earthquake_facility_intensities(decision_policy);
CREATE INDEX IF NOT EXISTS idx_facility_intensities_incident ON earthquake_facility_intensities(incident_id) WHERE incident_id IS NOT NULL;
$sparta_sql_017$;

  INSERT INTO public.sparta_schema_migrations (name, checksum)
  VALUES (v_name, v_checksum);
END
$sparta_mig_017$;

-- ----------------------------------------------------------------------------
-- Migration: 022_drive_file_registry.sql
-- SHA-256  : 05b17662ec1637a6cd3e6855d4daf4511f2c68a465e4086f610e93b7107364f6
-- ----------------------------------------------------------------------------
DO $sparta_mig_022$
DECLARE
  v_name CONSTANT VARCHAR(255) := '022_drive_file_registry.sql';
  v_checksum CONSTANT VARCHAR(64) := '05b17662ec1637a6cd3e6855d4daf4511f2c68a465e4086f610e93b7107364f6';
  v_recorded VARCHAR(64);
BEGIN
  SELECT checksum INTO v_recorded
  FROM public.sparta_schema_migrations
  WHERE name = v_name;

  IF v_recorded IS NOT NULL THEN
    IF v_recorded <> v_checksum THEN
      RAISE EXCEPTION 'CHECKSUM_DRIFT on % (recorded=%, expected=%)', v_name, v_recorded, v_checksum;
    END IF;
    RAISE NOTICE '[SKIP] % sudah terpasang (checksum terverifikasi).', v_name;
    RETURN;
  END IF;

  RAISE NOTICE '[APPLY] % ...', v_name;
  EXECUTE $sparta_sql_022$
-- Migration 022: Google Drive file registry
-- Purpose: Track where each report file lives (Google Drive id or local volume) and queue files
--          that could not reach Google Drive yet. storage_key matches the keys already used by
--          inspection, readiness, progress and milestone storage.
-- Safety: Additive only, no data.

CREATE TABLE IF NOT EXISTS stored_files (
    storage_key VARCHAR(255) PRIMARY KEY,
    category VARCHAR(32) NOT NULL,
    report_id VARCHAR(128) NOT NULL,
    mime_type VARCHAR(128) NOT NULL,
    file_size BIGINT NOT NULL DEFAULT 0,
    original_name VARCHAR(255),
    branch VARCHAR(128),
    location_name VARCHAR(255),
    drive_file_id VARCHAR(128),
    drive_folder_id VARCHAR(128),
    sync_status VARCHAR(16) NOT NULL DEFAULT 'PENDING',
    sync_attempts INTEGER NOT NULL DEFAULT 0,
    last_error TEXT,
    local_path TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    synced_at TIMESTAMPTZ,
    CONSTRAINT stored_files_category_check CHECK (category IN ('inspection', 'readiness', 'progress', 'milestone', 'final_pdf')),
    CONSTRAINT stored_files_sync_status_check CHECK (sync_status IN ('SYNCED', 'PENDING', 'FAILED'))
);

CREATE INDEX IF NOT EXISTS idx_stored_files_report ON stored_files (report_id);
CREATE INDEX IF NOT EXISTS idx_stored_files_pending ON stored_files (sync_status, updated_at) WHERE sync_status <> 'SYNCED';
$sparta_sql_022$;

  INSERT INTO public.sparta_schema_migrations (name, checksum)
  VALUES (v_name, v_checksum);
END
$sparta_mig_022$;

-- 4. Penguncian Akhir Hak Akses Minimum untuk Role Aplikasi Dummy
REVOKE CREATE ON SCHEMA public FROM siaga_dummy_app;
REVOKE TRUNCATE ON ALL TABLES IN SCHEMA public FROM siaga_dummy_app;
REVOKE ALL PRIVILEGES ON TABLE public.sparta_schema_migrations FROM PUBLIC;
REVOKE ALL PRIVILEGES ON TABLE public.sparta_schema_migrations FROM siaga_dummy_app;
GRANT SELECT ON TABLE public.sparta_schema_migrations TO siaga_dummy_app;

COMMIT;
