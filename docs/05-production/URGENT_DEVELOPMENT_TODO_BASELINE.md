# SPARTA SIAGA — Baseline To Do List Pengembangan Urgent

Dokumen ini menyimpan baseline rencana kerja bertahap untuk penyiapan ekosistem dummy terkendali, integrasi Google Drive/Spreadsheet, dan peluncuran operasional SPARTA SIAGA tanpa mengganggu layanan Production aktual.

---

## Ringkasan Status Tahapan

| Tahap | Ruang Lingkup | Status | Keterangan |
|---|---|---|---|
| **Tahap 1** | Persiapan Database & Ekosistem Dummy (`siaga_dummy`) | **Selesai & Terverifikasi (Database, Migration `001`–`017`, & Seeding Master Data)** | Database `siaga_dummy`, isolasi `pg_hba.conf`, role `siaga_dummy_migrator` & `siaga_dummy_app`, migration `001`–`017` (`17` migration, `38` tabel), `04_post_migration_grant_app_role.sql`, serta seeding & validasi master data dummy (`8` cabang, `30` toko `DMY001`–`DMY030`, `57` akun, `50` permissions) telah selesai dieksekusi & dikonfirmasi administrator di PostgreSQL 18.6 Dokploy. |
| **Tahap 2** | Autentikasi, Runtime Mode & Isolasi Aplikasi Dummy | **Implementasi Runtime & Auth Selesai; Rilis Subpath `/pengujian` Menunggu Resolusi Blocker PWA & Client Fetch** | Mode runtime `dummy` (`SPARTA_DUMMY_DATABASE_URL` + role `siaga_dummy_app`), login akun dummy ber-bcrypt & rate limit, isolasi cookie/JWT/refresh token, penonaktifan seluruh efek samping eksternal di server, non-DDL runtime compatibility, dan penanda UI `EKOSISTEM DUMMY` telah selesai & teruji offline/mocked. Worker dummy masih nonaktif. Aktivasi Production pada subpath `/pengujian` ditunda karena blocker `~101` `fetch("/api/...")` root-relative dan kebutuhan origin/SW isolation (`public/sw.js` v3 atau subdomain terpisah). |
| **Tahap 3** | Integrasi Google Drive & Sinkronisasi Master Toko Spreadsheet | **Pending** | Adaptasi referensi Google Drive (`sparta-engineering`) dengan OAuth existing dan `rootFolderId` terpisah antara SIAGA aktual dan dummy; integrasi Spreadsheet master toko (`1wvweYqTkS4PA1WKXARRn-vubv7qn6lqISHiSdKSZKcg`, GID `1609640061`) dan perubahan PDF bila diperlukan. |
| **Tahap 4** | Integrasi Master Foto Existing Toko & Verifikasi End-to-End | **Pending** | Integrasi master foto toko existing setelah proses download & upload selesai, uji alur penuh pada `siaga_dummy`, serta kesiapan rilis terkendali. |

---

## Detail Checklist Tahap 1

- [x] **1.1 Fixture & Validasi Master Data Dummy**
  - 8 cabang kanonik (`SIDOARJO`, `MANADO`, `LOMBOK`, `GORONTALO`, `CIANJUR`, `PALEMBANG`, `BATAM`, `BANJARMASIN`).
  - 30 toko (`DMY001`–`DMY030`) dengan koordinat final hasil analisis histori BMKG dan 0 tabrakan dengan `data/stores-master.csv`.
  - 57 akun (`7` role cabang × `8` cabang + `1` `dummy.ho.admin` bukan `System Admin`) dengan password acak kuat unik ber-hash `bcryptjs` (tidak disimpan di repo).
- [x] **1.2 Guard Keamanan & Script Administratif/Operasional Database**
  - Pemisahan role `siaga_dummy_migrator` (DDL/seed/reset) dan `siaga_dummy_app` (DML runtime minimum).
  - Isolasi koneksi non-disruptive ke database aktual `siaga` melalui `pg_hba.conf` `reject` + pencabutan privilege role dummy (tanpa `REVOKE CONNECT ... FROM PUBLIC`).
  - Penolakan keras terhadap fallback `DATABASE_URL`, database `siaga`, user `postgres`, atau reuse kredensial Production.
  - Script migrasi (`001`–`017`), provisioning 3 tabel runtime non-Portal (`04_post_migration_grant_app_role.sql`), seeding idempotent, validasi, reset transaksi aman (`DELETE FROM` berurutan FK), dan audit isolasi.
- [x] **1.3 Audit Kecukupan Skema & Stabilitas Test Environment**
  - Audit dependensi migration `018`, `020`, `021` terhadap runtime non-Portal selesai (`001`–`017` + 3 tabel runtime mencukupi).
  - Perbaikan deteksi `isTestExecutionContext()` di `lib/runtime-config.ts` sehingga suite `tests/dev-readonly-environment.test.ts` lulus 8/8 tanpa melemahkan guard `PRIVATE_STORAGE_ROOT`.
- [x] **1.4 Provisioning Database, Role, Isolasi `pg_hba.conf`, & Konfigurasi Schema `siaga_dummy` di Dokploy (PostgreSQL 18.6)**
  - Database `siaga_dummy` (owner `siaga_dummy_migrator`), role non-superuser `siaga_dummy_migrator` & `siaga_dummy_app` (localhost-only), penolakan akses ke `siaga`, dan `02_configure_dummy_privileges.sql` selesai & terverifikasi.
- [x] **1.5 Generator & Bundle SQL Migration Offline `001`–`017` (`psql` & Beekeeper Compatible)**
  - Dihasilkan deterministik di `database/dummy/bundles/siaga_dummy_migrations_001_to_017.sql` memakai `loadMigrationFiles()` + checksum SHA-256 + `DEFERRED_MIGRATIONS` + preflight `015` (kompatibel DB baru/kosong) + guard `current_database() = 'siaga_dummy'` & `current_user = 'siaga_dummy_migrator'` + penguncian `sparta_schema_migrations` (`SELECT`-only untuk `siaga_dummy_app`).
- [x] **1.6 Eksekusi Manual Migration 001–017 + `04_post_migration_grant_app_role.sql` di Dokploy (PostgreSQL 18.6)**
  - `17` migration terpasang (`38` tabel), migration deferred Portal tetap nonaktif, dan `siaga_dummy_app` terkonfirmasi tanpa hak `CREATE` maupun hak ubah `sparta_schema_migrations`.
- [x] **1.7 Generator & Bundle SQL Seeding Offline (`siaga_dummy_seed.sql`) + Kredensial Gitignored**
  - Dihasilkan di `database/dummy/bundles/siaga_dummy_seed.sql` (gitignored; 8 cabang, 30 toko `DMY001`–`DMY030`, 57 akun dengan hash bcrypt unik, 50 `role_permissions`, `BEGIN; SET LOCAL ROLE siaga_dummy_migrator;`, guard 17 migration, guard ketidakcocokan hash DB existing, dan validasi pra-`COMMIT`); daftar kredensial disimpan di `scratch/siaga-dummy-accounts.credentials.local` (gitignored, dipakai ulang otomatis pada regenerasi normal).
  - Guard DB diperketat untuk role `siaga_dummy_migrator`/`siaga_dummy_app` pasca-koneksi dan `check-dummy-isolation.ts` memeriksa seluruh database non-template serta membedakan penolakan PostgreSQL (`42501`/`28000`) dari error jaringan/timeout/SSL/DNS.
- [x] **1.8 Eksekusi Manual `siaga_dummy_seed.sql` & Verifikasi Hasil Seeding di Beekeeper / Dokploy**
  - Dikonfirmasi selesai oleh administrator (8 cabang, 30 toko `DMY001`–`DMY030`, 57 akun, 50 permissions terverifikasi).

---

## Detail Rencana Tahap 2–4

- **Tahap 2 (Runtime, Autentikasi, & Isolasi Dummy):**
  - [x] Konfigurasi runtime target dummy (`SPARTA_ENVIRONMENT=dummy`, `SPARTA_DUMMY_DATABASE_URL`, role `siaga_dummy_app`) yang terpisah total dari Production `siaga` dan Aiven `sparta_siaga_isolated`, termasuk verifikasi `current_database()` & `current_user` pra-query dan penolakan fallback.
  - [x] Login kredensial akun dummy ber-bcrypt, rate limiting brute force, blokir Quick Login & SSO Portal, pemisahan cookie (`siaga_dummy_session`/`siaga_dummy_refresh`), JWT secret & env tag terpisah, dan logout independen.
  - [x] Guard non-DDL pada helper `ensure*Table()` di `lib/*` agar kompatibel penuh dengan role runtime non-DDL `siaga_dummy_app` pada skema 38 tabel tanpa migration Portal `018`/`020`/`021`.
  - [x] Pencegahan seluruh efek samping eksternal di server (email, WhatsApp/distribusi, Web Push, sync toko, fallback CSV, Portal sync/provisioning, Maintenance AHO & integrasi eksternal, foto/storage aktual, worker/daemon).
  - [x] Dukungan awal `basePath: "/pengujian"`, pembaruan `public/sw.js` `v3`, dan penanda UI `EKOSISTEM DUMMY`.
  - [ ] **Blocker Aktivasi Production `/pengujian`:** Audit/migrasi ~101 pemanggilan client `fetch("/api/...")` & redirect root ke `withAppBasePath(...)` (atau gunakan subdomain/origin terpisah) + pastikan `public/sw.js` `v3` aktif di origin utama sebelum mengaktifkan akses mentor di Production.
  - [ ] Pemisahan worker monitoring gempa dummy terkendali (hanya setelah runtime & isolasi routing final diputuskan).
- **Tahap 3:**
  - [ ] Implementasi penyimpanan Google Drive berbasis OAuth existing dengan pemisahan folder root SIAGA aktual vs dummy.
  - [ ] Sinkronisasi Spreadsheet master toko (`1wvweYqTkS4PA1WKXARRn-vubv7qn6lqISHiSdKSZKcg`, GID `1609640061`).
  - [ ] Penyesuaian lampiran/PDF bila terkait penyimpanan Drive.
- **Tahap 4:**
  - [ ] Integrasi master foto existing toko setelah upload selesai.
  - [ ] Verifikasi UAT end-to-end ekosistem dummy sebelum persetujuan ke Production.

---

## Guardrails Tetap (Berlaku di Seluruh Tahap)

1. Tetap di branch `dev` dan `main` existing (tidak membuat branch tambahan).
2. Development tetap memakai Aiven (`sparta_siaga_isolated`); Production aktual tetap memakai `siaga`.
3. Dilarang menyalin data transaksi, akun karyawan, password, session, atau laporan aktual ke `siaga_dummy`.
4. Dilarang mengubah Portal SPARTA (`login-sparta`), menjalankan worker Production dari lokal, mengirim notifikasi/email aktual saat pengujian, atau menaruh kredensial di repository.
5. Dilarang melakukan push atau deployment sebelum otorisasi eksplisit.
