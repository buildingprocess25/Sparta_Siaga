-- ============================================================================
-- SPARTA SIAGA — Provisioning Role & Database Dummy (siaga_dummy)
-- Jalankan SEKALI oleh DBA pada database maintenance `postgres` di server
-- PostgreSQL Production setelah otorisasi administratif diberikan.
-- JANGAN dijalankan dari aplikasi atau script migration otomatis.
--
-- Ganti <STRONG_DUMMY_MIGRATOR_PASSWORD> dan <STRONG_DUMMY_APP_PASSWORD>
-- dengan password unik yang kuat sebelum mengeksekusi script ini.
--
-- Catatan PostgreSQL:
--   CREATE DATABASE tidak dapat dijalankan di dalam blok transaksi/DO.
--   Jika database `siaga_dummy` sudah ada, lewati baris CREATE DATABASE.
-- ============================================================================

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'siaga_dummy_migrator') THEN
    CREATE ROLE siaga_dummy_migrator WITH
      LOGIN
      PASSWORD '<STRONG_DUMMY_MIGRATOR_PASSWORD>'
      NOSUPERUSER
      NOCREATEDB
      NOCREATEROLE
      NOINHERIT
      NOREPLICATION
      NOBYPASSRLS;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'siaga_dummy_app') THEN
    CREATE ROLE siaga_dummy_app WITH
      LOGIN
      PASSWORD '<STRONG_DUMMY_APP_PASSWORD>'
      NOSUPERUSER
      NOCREATEDB
      NOCREATEROLE
      NOINHERIT
      NOREPLICATION
      NOBYPASSRLS;
  END IF;
END
$$;

ALTER ROLE siaga_dummy_migrator SET statement_timeout = '120s';
ALTER ROLE siaga_dummy_app SET statement_timeout = '30s';

-- Jalankan di luar blok transaksi (psql):
CREATE DATABASE siaga_dummy
  WITH OWNER = siaga_dummy_migrator
  ENCODING = 'UTF8'
  TEMPLATE = template0;

REVOKE ALL ON DATABASE siaga_dummy FROM PUBLIC;
GRANT CONNECT, TEMPORARY ON DATABASE siaga_dummy TO siaga_dummy_migrator;
GRANT CONNECT, TEMPORARY ON DATABASE siaga_dummy TO siaga_dummy_app;

-- Pastikan kedua role dummy TIDAK memiliki hak apa pun pada database aktual `siaga`.
REVOKE ALL PRIVILEGES ON DATABASE siaga FROM siaga_dummy_migrator, siaga_dummy_app;
