-- ============================================================================
-- SPARTA SIAGA — Penguncian Isolasi pada Database Aktual `siaga` (NON-DISRUPTIVE)
-- Jalankan oleh DBA saat terhubung langsung ke database aktual `siaga`:
--   psql -d siaga -f database/dummy/03_harden_actual_db_isolation.sql
--
-- PENTING — KEAMANAN OPERASIONAL:
--   JANGAN menjalankan `REVOKE CONNECT ON DATABASE siaga FROM PUBLIC;` secara
--   langsung pada server Production karena dapat memutus koneksi layanan,
--   monitoring, backup, atau role aplikasi existing yang mengandalkan grant PUBLIC.
--
-- Mekanisme isolasi utama yang direkomendasikan (zero-disruption):
--   Tambahkan aturan `reject` khusus role dummy pada file `pg_hba.conf`, lalu
--   reload konfigurasi tanpa restart server (`SELECT pg_reload_conf();`).
-- ============================================================================

DO $$
BEGIN
  IF current_database() <> 'siaga' THEN
    RAISE EXCEPTION 'ABORT: Script ini hanya boleh dijalankan pada database aktual siaga, bukan %', current_database();
  END IF;
END
$$;

-- 1. Audit read-only seluruh role login non-superuser & hak CONNECT ke `siaga`
SELECT
  r.rolname,
  has_database_privilege(r.rolname, 'siaga', 'CONNECT') AS can_connect_siaga
FROM pg_roles r
WHERE NOT r.rolsuper
  AND r.rolcanlogin
ORDER BY r.rolname;

-- 2. Audit read-only apakah PUBLIC masih memiliki hak pada tabel schema public `siaga`
SELECT
  grantee,
  table_schema,
  table_name,
  privilege_type
FROM information_schema.role_table_grants
WHERE grantee = 'PUBLIC'
  AND table_schema = 'public'
ORDER BY table_name, privilege_type;

-- 3. Pencabutan hak eksplisit HANYA dari kedua role dummy pada database `siaga`.
--    Aman dijalankan tanpa mengganggu role Production maupun `sparta_siaga_readonly`.
REVOKE ALL PRIVILEGES ON DATABASE siaga FROM siaga_dummy_migrator, siaga_dummy_app;
REVOKE ALL PRIVILEGES ON SCHEMA public FROM siaga_dummy_migrator, siaga_dummy_app;
REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM siaga_dummy_migrator, siaga_dummy_app;
REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public FROM siaga_dummy_migrator, siaga_dummy_app;
REVOKE ALL PRIVILEGES ON ALL FUNCTIONS IN SCHEMA public FROM siaga_dummy_migrator, siaga_dummy_app;

-- ============================================================================
-- 4. LANGKAH WAJIB DBA — Pembatasan Koneksi Level `pg_hba.conf` (Zero Disruption)
--    Tambahkan 3 baris berikut DI BAGIAN PALING ATAS aturan koneksi pada
--    `pg_hba.conf` (SEBELUM baris host/hostssl umum):
--
--      host    siaga    siaga_dummy_app,siaga_dummy_migrator    0.0.0.0/0    reject
--      host    siaga    siaga_dummy_app,siaga_dummy_migrator    ::/0         reject
--      local   siaga    siaga_dummy_app,siaga_dummy_migrator                 reject
--
--    Kemudian reload tanpa restart PostgreSQL:
--      SELECT pg_reload_conf();
--
--    Alternatif fallback (HANYA jika managed PostgreSQL tidak mengizinkan
--    edit pg_hba.conf, dan HANYA setelah DBA memverifikasi seluruh role aktif
--    pada query langkah 1 sudah memiliki GRANT CONNECT ON DATABASE siaga
--    secara eksplisit):
--      -- REVOKE CONNECT ON DATABASE siaga FROM PUBLIC;
-- ============================================================================
