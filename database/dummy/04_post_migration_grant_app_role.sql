-- ============================================================================
-- SPARTA SIAGA — Sinkronisasi Tabel Runtime & Hak Akses `siaga_dummy`
-- Jalankan pada database `siaga_dummy` setelah `pnpm dummy:migrate` selesai:
--   psql -d siaga_dummy -f database/dummy/04_post_migration_grant_app_role.sql
--
-- Mencakup:
--   1. Idempotent CREATE TABLE IF NOT EXISTS untuk 3 tabel runtime non-Portal
--      yang tidak dibuat oleh migration 001..017 (agar siaga_dummy_app yang
--      tidak memiliki hak DDL CREATE tetap dapat berjalan penuh tanpa
--      mengaktifkan migration Portal 018/020/021).
--   2. Pemberian hak DML minimum (SELECT, INSERT, UPDATE, DELETE) kepada
--      `siaga_dummy_app` tanpa CREATE maupun TRUNCATE.
-- ============================================================================

DO $$
BEGIN
  IF current_database() <> 'siaga_dummy' THEN
    RAISE EXCEPTION 'ABORT: Script ini hanya boleh dijalankan pada database siaga_dummy, bukan %', current_database();
  END IF;
END
$$;

-- 1. Tabel runtime web push (sesuai lib/web-push-service.ts)
CREATE TABLE IF NOT EXISTS user_push_subscriptions (
  id VARCHAR(64) PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  user_agent TEXT,
  branch VARCHAR(64),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  device_type VARCHAR(32) DEFAULT 'unknown',
  last_success_at TIMESTAMPTZ,
  last_failure_at TIMESTAMPTZ,
  failure_count INTEGER DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_push_sub_user ON user_push_subscriptions(user_id);
CREATE INDEX IF NOT EXISTS idx_push_sub_branch ON user_push_subscriptions(branch);

CREATE TABLE IF NOT EXISTS push_event_deliveries (
  id VARCHAR(128) PRIMARY KEY,
  event_id VARCHAR(64) NOT NULL,
  endpoint TEXT NOT NULL,
  user_id VARCHAR(64) NOT NULL,
  branch VARCHAR(64),
  device_type VARCHAR(32),
  status VARCHAR(32) NOT NULL,
  status_code INTEGER,
  error_message TEXT,
  dispatched_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT uq_push_event_endpoint UNIQUE (event_id, endpoint)
);
CREATE INDEX IF NOT EXISTS idx_push_event_del_event ON push_event_deliveries(event_id);

-- 2. Tabel runtime riwayat sinkronisasi toko (sesuai lib/google-sheets-sync.ts)
CREATE TABLE IF NOT EXISTS store_sync_history (
  id TEXT PRIMARY KEY,
  sync_source TEXT NOT NULL,
  status TEXT NOT NULL,
  started_at TIMESTAMPTZ NOT NULL,
  completed_at TIMESTAMPTZ,
  records_read INTEGER DEFAULT 0,
  records_added INTEGER DEFAULT 0,
  records_updated INTEGER DEFAULT 0,
  records_skipped INTEGER DEFAULT 0,
  records_failed INTEGER DEFAULT 0,
  error_message TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. Kunci privilege `siaga_dummy_app` hanya untuk DML runtime minimum
REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM siaga_dummy_app;
REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public FROM siaga_dummy_app;
REVOKE ALL PRIVILEGES ON ALL FUNCTIONS IN SCHEMA public FROM siaga_dummy_app;
REVOKE CREATE ON SCHEMA public FROM siaga_dummy_app;

GRANT USAGE ON SCHEMA public TO siaga_dummy_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO siaga_dummy_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO siaga_dummy_app;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO siaga_dummy_app;

-- 4. Lindungi histori migration: siaga_dummy_app dilarang mengubah sparta_schema_migrations
DO $$
BEGIN
  IF to_regclass('public.sparta_schema_migrations') IS NOT NULL THEN
    EXECUTE 'REVOKE ALL PRIVILEGES ON TABLE public.sparta_schema_migrations FROM PUBLIC';
    EXECUTE 'REVOKE ALL PRIVILEGES ON TABLE public.sparta_schema_migrations FROM siaga_dummy_app';
    EXECUTE 'GRANT SELECT ON TABLE public.sparta_schema_migrations TO siaga_dummy_app';
  END IF;
END
$$;
