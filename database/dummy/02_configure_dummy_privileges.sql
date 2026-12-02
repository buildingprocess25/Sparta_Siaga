-- ============================================================================
-- SPARTA SIAGA — Konfigurasi Privilege Schema `siaga_dummy`
-- Jalankan SEKALI oleh DBA saat terhubung langsung ke `siaga_dummy`:
--   psql -d siaga_dummy -f database/dummy/02_configure_dummy_privileges.sql
-- ============================================================================

DO $$
BEGIN
  IF current_database() <> 'siaga_dummy' THEN
    RAISE EXCEPTION 'ABORT: Script ini hanya boleh dijalankan pada database siaga_dummy, bukan %', current_database();
  END IF;
END
$$;

-- Pastikan fungsi gen_random_uuid() tersedia pada semua versi PostgreSQL.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Kunci schema public agar hanya migrator yang dapat membuat/mengubah objek DDL.
REVOKE ALL ON SCHEMA public FROM PUBLIC;
ALTER SCHEMA public OWNER TO siaga_dummy_migrator;
GRANT USAGE, CREATE ON SCHEMA public TO siaga_dummy_migrator;

-- Role runtime aplikasi hanya boleh menggunakan schema (tanpa CREATE / DDL).
REVOKE CREATE ON SCHEMA public FROM siaga_dummy_app;
GRANT USAGE ON SCHEMA public TO siaga_dummy_app;

-- Default privileges untuk objek yang dibuat oleh siaga_dummy_migrator:
-- Role runtime hanya memperoleh hak DML minimum (tanpa TRUNCATE/REFERENCES/TRIGGER).
ALTER DEFAULT PRIVILEGES FOR ROLE siaga_dummy_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO siaga_dummy_app;

ALTER DEFAULT PRIVILEGES FOR ROLE siaga_dummy_migrator IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO siaga_dummy_app;

ALTER DEFAULT PRIVILEGES FOR ROLE siaga_dummy_migrator IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO siaga_dummy_app;
