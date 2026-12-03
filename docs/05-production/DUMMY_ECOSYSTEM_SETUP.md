# SPARTA SIAGA — Panduan Ekosistem Database Dummy (`siaga_dummy`)

Dokumen ini menjadi panduan resmi bagi DBA dan tim engineering untuk menyiapkan database `siaga_dummy` secara aman, sederhana, dan terisolasi penuh dari database Production aktual (`siaga`) maupun database Development Aiven (`sparta_siaga_isolated`).

---

## 1. Arsitektur Database & Pemisahan Role

| Environment / Ekosistem | Target Database | Role PostgreSQL | Fungsi |
|---|---|---|---|
| **Production Aktual** | `siaga` (server PostgreSQL Production) | Role Production existing | Operasional resmi SPARTA SIAGA |
| **Development Terisolasi** | `sparta_siaga_isolated` (Aiven) | `avnadmin` | Pengujian lokal (`pnpm dev:local`) |
| **Development Read-Only** | `siaga` (server PostgreSQL Production) | `sparta_siaga_readonly` (`SELECT`-only) | Inspeksi data aktual read-only |
| **Ekosistem Dummy** | `siaga_dummy` (server PostgreSQL Production) | `siaga_dummy_migrator` (DDL/seed/reset) & `siaga_dummy_app` (DML runtime) | Uji coba terkendali 8 cabang, 30 toko, 57 akun dummy |

### Garis Pengaman Aplikasi (Fail-Closed Guards)

- Seluruh script `scripts/dummy/*` hanya membaca `SPARTA_DUMMY_MIGRATOR_DATABASE_URL` / `SPARTA_DUMMY_DATABASE_URL` dan **tidak pernah** fallback ke `DATABASE_URL`.
- Target bernama `siaga`, `postgres`, `template0`, `template1`, user `postgres`, atau kredensial yang sama dengan `DATABASE_URL` ditolak otomatis.
- Operasi tulis (`migrate`, `seed`, `reset`) ke host non-lokal mewajibkan flag `--confirm-target=siaga_dummy`.

---

## 2. Status Provisioning & Checklist Eksekusi Manual (PostgreSQL 18.6 Dokploy)

Status provisioning server saat ini:
- **Selesai:** Database `siaga_dummy` (owner `siaga_dummy_migrator`), role `siaga_dummy_migrator` & `siaga_dummy_app` (non-superuser, password unik, `LOGIN`), pembatasan `pg_hba.conf` yang mengizinkan kedua role dummy **hanya ke database `siaga_dummy` melalui `localhost`** dan menolak akses ke seluruh database lainnya (`siaga`, `postgres`, dll.), `02_configure_dummy_privileges.sql`, migration `001`–`017` (`17` migration terpasang, `38` tabel), dan `04_post_migration_grant_app_role.sql` (`siaga_dummy_app` tanpa hak `CREATE` dan read-only pada `sparta_schema_migrations`).
- **Perlu dijalankan ulang:** bundle migrasi kini juga memuat `022_drive_file_registry.sql` (total `18` migration). Jalankan ulang bundle migrasi di `siaga_dummy` (Langkah 4A/4B): `001`–`017` otomatis di-skip setelah checksum terverifikasi, hanya `022` yang diterapkan. Hak DML `siaga_dummy_app` pada tabel baru `stored_files` mengikuti default privileges dari `02_configure_dummy_privileges.sql`.
- **Langkah berikutnya:** Eksekusi manual offline SQL seeding bundle [siaga_dummy_seed.sql](../../database/dummy/bundles/siaga_dummy_seed.sql) melalui Beekeeper Studio atau `psql`, lalu verifikasi hasil seeding.

### Langkah 1–3 (Referensi Script Awal DBA — Sudah Dijalankan di Dokploy)

1. `psql -d postgres -f database/dummy/01_create_roles_and_database.sql`
2. `psql -d siaga_dummy -f database/dummy/02_configure_dummy_privileges.sql`
3. `psql -d siaga -f database/dummy/03_harden_actual_db_isolation.sql` + aturan `pg_hba.conf` yang membatasi `siaga_dummy_migrator` dan `siaga_dummy_app` **hanya ke database `siaga_dummy` melalui `localhost` (`127.0.0.1` / `::1`) dan menolak akses ke seluruh database lain (`siaga`, `postgres`, dll.)**, diikuti `SELECT pg_reload_conf();` (**jangan** jalankan `REVOKE CONNECT ON DATABASE siaga FROM PUBLIC` pada Production).

### Langkah 4 — Generate & Verifikasi Offline SQL Migration Bundle (`001`–`017` + `022`)

Bundle SQL tunggal dihasilkan secara offline dari `loadMigrationFiles()` dan `DEFERRED_MIGRATIONS` ([migrate-production.mjs](../../scripts/migrate-production.mjs)). Nama file bundle tetap `..._001_to_017.sql`, tetapi isinya `18` migration (`001`–`017` dan `022_drive_file_registry.sql`). Konsistensi checksum lintas Windows dan Linux dijaga lewat `.gitattributes` (`text eol=lf` untuk file migration dan `database/dummy/bundles/*.sql`):
- Lokasi bundle: [siaga_dummy_migrations_001_to_017.sql](../../database/dummy/bundles/siaga_dummy_migrations_001_to_017.sql)
- Regenerasi / cek sinkronisasi checksum secara offline:
  ```bash
  pnpm dummy:bundle:migrations
  pnpm dummy:bundle:migrations:check
  ```
- Isi pengaman di dalam bundle:
  - Transaksi atomik tunggal (`BEGIN; ... COMMIT;`) sehingga setiap kegagalan langsung melakukan `ROLLBACK`.
  - Guard wajib di awal sebelum DDL apa pun: menolak eksekusi bila `current_database() <> 'siaga_dummy'`, `current_user <> 'siaga_dummy_migrator'`, atau role berstatus superuser; serta mengunci transaksi dengan `pg_advisory_xact_lock(7421839)`.
  - Preflight `report_approval_outbox` sebelum `015` (aman untuk database baru/kosong dan memvalidasi struktur bila tabel sudah ada).
  - Pencatatan & verifikasi SHA-256 checksum pada `public.sparta_schema_migrations`.
  - Penguncian `public.sparta_schema_migrations` agar `siaga_dummy_app` hanya berhak `SELECT` (dilarang `INSERT`/`UPDATE`/`DELETE`/`TRUNCATE`).

### Langkah 4A — Eksekusi Manual via `psql` di Dokploy (PostgreSQL 18.6)

Jalankan dari dalam container/host PostgreSQL Dokploy (karena `pg_hba.conf` mengizinkan koneksi dummy hanya melalui `localhost`):

```bash
psql -h 127.0.0.1 -U siaga_dummy_migrator -d siaga_dummy -v ON_ERROR_STOP=1 -f database/dummy/bundles/siaga_dummy_migrations_001_to_017.sql
psql -h 127.0.0.1 -U siaga_dummy_migrator -d siaga_dummy -v ON_ERROR_STOP=1 -f database/dummy/04_post_migration_grant_app_role.sql
```

*(Alternatif bila menjalankan `psql` lewat stdin container: `psql -h 127.0.0.1 -U siaga_dummy_migrator -d siaga_dummy -v ON_ERROR_STOP=1 < siaga_dummy_migrations_001_to_017.sql`).*

### Langkah 4B — Eksekusi Manual via Beekeeper Studio (Kompatibel Penuh)

Bundle ini tidak menggunakan meta-command khusus `psql` (`\set`, `\if`, `\c`), sehingga kompatibel penuh dijalankan melalui **Beekeeper Studio**:

1. Buat koneksi **PostgreSQL** baru dengan **SSH Tunnel** ke server Dokploy agar koneksi ke PostgreSQL diterima sebagai `localhost` (`127.0.0.1:5432`) sesuai aturan `pg_hba.conf`.
2. Isi kredensial:
   - Host: `127.0.0.1`, Port: `5432`, Database: `siaga_dummy`
   - User: `siaga_dummy_migrator` *(wajib migrator, bukan `siaga_dummy_app` maupun `postgres`)*
3. Buka file `database/dummy/bundles/siaga_dummy_migrations_001_to_017.sql` di SQL editor Beekeeper, lalu jalankan **seluruh isi file sekaligus** (**Run All / Execute** — jangan jalankan sebagian per baris karena seluruh bundle dibungkus dalam satu transaksi `BEGIN; ... COMMIT;`).
4. Setelah sukses, buka `database/dummy/04_post_migration_grant_app_role.sql` di koneksi yang sama (`siaga_dummy_migrator` @ `siaga_dummy`) lalu jalankan seluruh isi file.
5. Verifikasi cepat hasil migrasi (bisa di Beekeeper maupun `psql`):
   ```sql
   SELECT COUNT(*) AS applied_count FROM public.sparta_schema_migrations; -- harus 18
   SELECT name, LEFT(checksum, 12) AS sha_prefix, applied_at FROM public.sparta_schema_migrations ORDER BY name;
   SELECT has_table_privilege('siaga_dummy_app', 'public.sparta_schema_migrations', 'SELECT') AS app_can_select,
          has_table_privilege('siaga_dummy_app', 'public.sparta_schema_migrations', 'INSERT') AS app_can_insert,
          has_table_privilege('siaga_dummy_app', 'public.sparta_schema_migrations', 'UPDATE') AS app_can_update,
          has_table_privilege('siaga_dummy_app', 'public.sparta_schema_migrations', 'DELETE') AS app_can_delete,
          has_schema_privilege('siaga_dummy_app', 'public', 'CREATE') AS app_can_create;
   -- Ekspektasi: app_can_select = true, empat kolom lainnya = false
   ```

### Langkah 5 — Generate & Eksekusi Manual Offline SQL Seeding Bundle (`siaga_dummy_seed.sql`)

Bundle SQL seeding tunggal dihasilkan secara offline dari [seed-dummy.ts](../../scripts/dummy/seed-dummy.ts) dan single-source-of-truth fixture dummy:
- Lokasi bundle SQL (gitignored): `database/dummy/bundles/siaga_dummy_seed.sql`
- Lokasi file kredensial (gitignored, hanya lokal): `scratch/siaga-dummy-accounts.credentials.local`
- Regenerasi / validasi offline:
  ```bash
  pnpm dummy:bundle:seed
  pnpm dummy:bundle:seed:check
  ```
  - Regenerasi normal (`pnpm dummy:bundle:seed`) **otomatis menggunakan kembali** `scratch/siaga-dummy-accounts.credentials.local` yang sudah ada serta memverifikasi kecocokan 57 hash bcrypt dengan bundle SQL (tidak menghasilkan password baru dan tidak menimpa kredensial secara diam-diam).
  - Rotasi password hanya dilakukan secara eksplisit dengan `pnpm dummy:bundle:seed -- --rotate-passwords`.
- Pengaman di dalam bundle:
  - Transaksi atomik tunggal `BEGIN;` diikuti langsung oleh `SET LOCAL ROLE siaga_dummy_migrator;` (sehingga dapat dijalankan langsung di Beekeeper menggunakan koneksi administrator existing pada `siaga_dummy` maupun langsung sebagai `siaga_dummy_migrator`) dan ditutup `COMMIT;`.
  - Guard wajib sebelum perubahan data: memastikan `current_database() = 'siaga_dummy'`, `current_user = 'siaga_dummy_migrator'`, non-superuser, serta memverifikasi tepat 18 migration (`001`–`017` dan `022`) dan checksum SHA-256 pada `public.sparta_schema_migrations`. Karena itu bundle migrasi wajib dijalankan lebih dulu sebelum bundle seed.
  - Guard hash existing (`DO $sparta_seed_hash_guard$`): dalam mode non-rotasi, bila `public.users` sudah memiliki `password_hash` yang berbeda dari hash pada bundle SQL, eksekusi langsung dihentikan (`ROLLBACK`) dengan pesan error yang jelas.
  - Idempotent (`ON CONFLICT ... DO UPDATE`, mempertahankan `password_hash` existing lewat `COALESCE`) dan bebas `DELETE`/`TRUNCATE`/`DROP`.
  - Validasi integritas sebelum `COMMIT;` (memastikan tepat `30` toko `DMY001`–`DMY030` pada `8` cabang, `57` akun tanpa `System Admin` dengan `57` hash bcrypt unik, dan `50` `role_permissions`; jika meleset, seluruh transaksi otomatis `ROLLBACK`).

#### Cara Eksekusi di Beekeeper Studio

1. Buka koneksi PostgreSQL ke database `siaga_dummy` (dapat menggunakan koneksi administrator existing via SSH tunnel `127.0.0.1`, karena bundle menjalankan `BEGIN;` lalu `SET LOCAL ROLE siaga_dummy_migrator;`).
2. Buka / salin seluruh isi `database/dummy/bundles/siaga_dummy_seed.sql` ke SQL Editor Beekeeper Studio tanpa modifikasi manual.
3. Jalankan seluruh script sekaligus (**Run All / Execute**).

#### Cara Eksekusi Alternatif via `psql` (Dokploy)

```bash
psql -h 127.0.0.1 -U siaga_dummy_migrator -d siaga_dummy -v ON_ERROR_STOP=1 -f database/dummy/bundles/siaga_dummy_seed.sql
```

#### Query Verifikasi Setelah Seeding

```sql
-- 1. Cek komposisi 8 cabang & 30 toko dummy (DMY001-DMY030)
SELECT cabang, COUNT(*) AS store_count
FROM public.stores
GROUP BY cabang
ORDER BY cabang;
-- Ekspektasi: BANJARMASIN=2, BATAM=2, CIANJUR=3, GORONTALO=5, LOMBOK=5, MANADO=5, PALEMBANG=3, SIDOARJO=5 (Total = 30)

-- 2. Cek komposisi 57 akun dummy (56 BRANCH + 1 HO Admin non-System-Admin)
SELECT
  COUNT(*) AS total_users,
  COUNT(*) FILTER (WHERE scope = 'BRANCH') AS branch_users,
  COUNT(*) FILTER (WHERE scope = 'HO' AND business_role = 'admin' AND system_role = 'USER') AS ho_admin_users,
  COUNT(*) FILTER (WHERE system_role = 'ADMIN') AS system_admin_users,
  COUNT(DISTINCT password_hash) AS distinct_password_hashes
FROM public.users;
-- Ekspektasi: total_users=57, branch_users=56, ho_admin_users=1, system_admin_users=0, distinct_password_hashes=57

-- 3. Cek kelengkapan 7 role per cabang
SELECT branch, COUNT(*) AS role_count
FROM public.users
WHERE scope = 'BRANCH'
GROUP BY branch
ORDER BY branch;
-- Ekspektasi: masing-masing 7 untuk 8 cabang

-- 4. Cek 50 role_permissions & setting default testing_mode
SELECT business_role, COUNT(*) AS allow_count
FROM public.role_permissions
WHERE effect = 'ALLOW'
GROUP BY business_role
ORDER BY business_role;
-- Ekspektasi: total = 50 (admin=4, bbc=5, bbs=7, bec=5, bes=8, bm=7, bmc=5, bms=9)

SELECT key, value FROM public.system_settings WHERE key = 'testing_mode';
-- Ekspektasi: testing_mode = {"enabled": false}
```

### Langkah 6 — Reset Data Transaksi Dummy (Kapan Saja Dibutuhkan)

```bash
pnpm dummy:reset-transactions --dry-run
pnpm dummy:reset-transactions --confirm-target=siaga_dummy
```

Mengosongkan data transaksi/sesi/log dengan `DELETE FROM` dalam urutan FK aman tanpa menyentuh `stores`, `users`, `role_permissions`, `system_settings`, maupun `sparta_schema_migrations`.

---

## 3. Audit Kecukupan Skema (`001`–`017` vs `018` / `020` / `021`)

Hasil audit kode runtime `app/` dan `lib/`:

| Kelompok Migration | Status di `siaga_dummy` | Kecukupan & Catatan Teknis |
|---|---|---|
| **`001`–`017`, `022`** | **Diterapkan** (`022` setelah bundle migrasi dijalankan ulang) | Mencukupi seluruh tabel inti operasional SIAGA (`stores`, `users`, `incidents`, `notification_logs`, `report_instructions`, `estimations`, `report_estimation_routes`, `report_progress_updates`, `report_progress_photos`, `role_permissions`, `user_permission_overrides`, `permission_audit_logs`, `earthquake_events`, `report_distributions`, `report_completion_approvals`, `report_completion_approval_history`, `report_milestones`, `integration_api_keys`, `integration_sync_logs`, `facilities`, `facility_import_runs`, `facility_audit_logs`, `earthquake_source_events`, `earthquake_reconciliation_cases`, `incident_pic_history`, `incident_repair_links`, `earthquake_reconciliation_audit`, `incident_repair_link_history`, `user_sessions`, `system_settings`, `system_audit_logs`, `report_approval_outbox`, `earthquake_shakemaps`, `earthquake_facility_intensities`, dan `stored_files` dari `022`). |
| **3 Tabel Runtime Non-Portal** (`user_push_subscriptions`, `push_event_deliveries`, `store_sync_history`) | **Disiapkan di `04_post_migration_grant_app_role.sql`** | Sebelumnya dibuat lazy via `CREATE TABLE IF NOT EXISTS` di runtime; dibuat eksplisit saat provisioning agar role non-DDL `siaga_dummy_app` tidak gagal atau perlu hak `CREATE`. |
| **`018_user_sync_metadata_and_sso_status.sql`** | **Deferred** | Kolom `sso_status`, `secondary_branches`, `multi_roles`, `sync_metadata` hanya dipakai oleh jalur Portal SSO/sync (`lib/sso-service.ts`, `lib/user-sync-service.ts`, `lib/auth.ts`). `lib/user-db.ts` membaca `row.sso_status` dengan aman (`!== undefined ? ... : null`) dan `quick-login` mengecek kolom via `information_schema.columns`. |
| **`020_sparta_user_provisioning_stage.sql`** | **Deferred** | Tabel `sparta_provisioning_state` & kolom `last_provisioned_at` / `pending_portal_branch` hanya dipakai oleh `lib/sparta-provisioning.ts` saat endpoint provisioning Portal diaktifkan. `lib/user-db.ts` membaca dengan aman sebagai `null`. |
| **`021_sparta_master_conversion_stage.sql`** | **Deferred** | Tabel `sparta_master_branches` / `sparta_master_sync_state` dan kolom `branch_code` / `is_active` / `master_source` seluruhnya di-gate oleh `SPARTA_BRANCH_MASTER_ENABLED=true` atau `STORE_MASTER_SOURCE=portal`. Saat flag tetap `false` / non-`portal`, seluruh query runtime memakai `cabang`/`branch` existing. |

**Catatan untuk Tahap 2 (Runtime Dummy Login & App):** Helper lazy-DDL `ensure*Table()` di `lib/*` (`session-service.ts`, `completion-approval-service.ts`, `milestone-service.ts`, `progress-service.ts`, `estimation-service.ts`, `estimation-db.ts`, `distribution-service.ts`, `incident-db.ts`, `report-lifecycle-service.ts`, `web-push-service.ts`) telah dijaga agar melewati DDL runtime ketika Ekosistem Dummy aktif (`siaga_dummy_app` berjalan tanpa hak `CREATE` maupun ownership tabel).

---

## 4. Master Data Dummy & Persiapan Tahap Berikutnya

- **Fixture tunggal:** [stores-dummy.csv](../../data/dummy/stores-dummy.csv) & [dummy-master-fixture.ts](../../lib/dummy/dummy-master-fixture.ts) — 8 cabang, 30 toko (`DMY001`–`DMY030`), 57 akun (`7` role cabang × `8` cabang + `1` `dummy.ho.admin` bukan `System Admin`).
- **Google Drive:** lihat Bagian 6A. Root dummy wajib terpisah dari root Production `DOKUMEN SPARTA`.
- **Spreadsheet master toko:** ID `1wvweYqTkS4PA1WKXARRn-vubv7qn6lqISHiSdKSZKcg`, GID `1609640061` (diimplementasikan di tahap integrasi selanjutnya).
- **Master foto existing toko:** Ditunda sampai proses download & upload selesai.

---

## 5. Arsitektur Runtime & Autentikasi Ekosistem Dummy

### Pemisahan Runtime & Pool Database
- **Satu codebase, dua instance terpisah:**
  - Instance **Production Aktual** memakai `NODE_ENV=production` tanpa flag dummy, pool `getProductionDbPool()` ke database `siaga` (`DATABASE_URL`), cookie `siaga_session`/`siaga_refresh`, dan `JWT_SECRET`.
  - Instance **Ekosistem Dummy** diaktifkan eksplisit dengan `APP_ENV=dummy` / `SPARTA_ENVIRONMENT=dummy` (atau `SPARTA_DUMMY_MODE=true`), memakai pool `getDummyDbPool()` ke `siaga_dummy` (`SPARTA_DUMMY_DATABASE_URL` dengan role `siaga_dummy_app`), cookie `siaga_dummy_session`/`siaga_dummy_refresh`, dan `SPARTA_DUMMY_JWT_SECRET`.
- **Fail-closed & Verifikasi Pra-Query (`lib/db.ts`):**
  - `wrapDummyPool()` memanggil `verifyDummyRuntimeConnection()` sebelum query/connect pertama kali, memeriksa `current_database() = 'siaga_dummy'`, `current_user = 'siaga_dummy_app'`, non-superuser, tidak punya `CREATE` pada schema `public`, dan tidak punya hak tulis ke `sparta_schema_migrations`.
  - `getOperationalDbPool()` mengutamakan mode dummy sebelum `isTestExecutionContext()` maupun `isTestingModeActiveSync()`, sehingga `testing_mode` tidak pernah menjadi penentu routing dummy.
  - `getProductionDbPool()`, `getIsolatedDbPool()`, dan `getProductionReadOnlyDbPool()` menolak keras jika dipanggil saat mode dummy aktif.
  - Instance dummy **tidak membutuhkan** `DATABASE_URL`, `SPARTA_INTERNAL_WORKER_SECRET`, maupun kredensial VAPID actual.

### Autentikasi, Rate Limiting, & Isolasi Session
- **Login Kredensial Dummy (`POST /api/auth/login`):**
  - Memverifikasi username/email + password dengan `bcryptjs` secara constant-time tanpa Quick Login dan tanpa SSO Portal.
  - Menerapkan sliding-window rate limiting (`lib/dummy/dummy-auth.ts`): maksimal 5 kegagalan/15 menit per identifier dan 15 kegagalan/15 menit per IP -> HTTP `429 Too Many Requests` + header `Retry-After`.
  - `isDummyAccountIdentity()` memastikan hanya 57 akun dummy valid (`usr_dummy_*`, `dummy.*`, `@dummy.siaga.internal`, `systemRole = 'USER'`, `source = 'LOCAL'`, role & cabang tervalidasi). `dummy.ho.admin` wajib tetap `systemRole = 'USER'` (bukan `System Admin`).
- **Isolasi Silang Actual ↔ Dummy:**
  - Cookie dipisah (`siaga_dummy_session` & `siaga_dummy_refresh`, dengan `path=/pengujian` jika mounted pada `/pengujian`).
  - JWT ditandatangani memakai `SPARTA_DUMMY_JWT_SECRET` (wajib berbeda dari `JWT_SECRET` di Production) dan klaim `env = "dummy"`, sedangkan refresh token berawalan `dummy.<43-char>`.
  - `canUseSessionIdentity()` dan `POST /api/auth/login` memblokir akun dummy masuk ke Production aktual (`403 DUMMY_ACCOUNT_FORBIDDEN_IN_PRODUCTION`) dan memblokir akun karyawan aktual / System Admin masuk ke Dummy.
  - `POST /api/auth/logout` hanya mencabut session dan menghapus cookie milik instance aktif.

### Pencegahan Efek Samping Eksternal (Server-Side)
- **Email & WhatsApp:** `lib/email-service.ts`, `app/api/admin/email/route.ts`, dan `lib/distribution-service.ts` memblokir SMTP/email & distribusi WhatsApp (`suppressed_testing_mode` / `403 DUMMY_EXTERNAL_SIDE_EFFECT_BLOCKED`).
- **Web Push:** `lib/web-push-service.ts`, `/api/notifications/push/subscribe`, dan `/api/notifications/push/test` memblokir registrasi dan pengiriman push aktual (`403`).
- **Sinkronisasi Toko & Loader:** `lib/store-sync.ts`, `lib/google-sheets-sync.ts`, dan `/api/stores/sync` diblokir (`403`); `getOrLoadMasterStores()` hanya membaca dari tabel `stores` pada `siaga_dummy` tanpa fallback ke `data/stores-master.csv`.
- **Portal & Maintenance AHO:** `branchMasterEnabled()` & `portalStoresEnabled()` selalu `false`; `/internal/sparta/provision`, `/api/admin/users/sync`, `/api/integrations/*`, `/api/aho*`, `getMaintenanceDbPool()`, dan `getExternalSystemConfig()` diblokir di sisi server.
- **Storage Foto & Worker:** `SPARTA_DUMMY_PRIVATE_STORAGE_ROOT` wajib terpisah dari `PRIVATE_STORAGE_ROOT` aktual; fallback `public/uploads/progress` dan `/api/profile/avatar` diblokir; `server-daemon.ts` dan endpoint `/api/notifications/worker`, `/api/incidents/expiration`, serta `/api/notifications/approval-outbox` (POST) diblokir (`403 DUMMY_WORKER_DISABLED`).

---

## 6. Variabel Environment Dummy & Konsistensi Build/Runtime (Placeholder)

| Variabel | Wajib di Production Dummy | Nilai / Contoh Placeholder | Keterangan |
|---|---|---|---|
| `SPARTA_ENVIRONMENT` / `APP_ENV` | Ya | `dummy` | Mengaktifkan mode runtime Ekosistem Dummy secara eksplisit (`NODE_ENV=production`). Keduanya harus konsisten. |
| `NEXT_PUBLIC_SPARTA_ENVIRONMENT` | Ya (build & runtime) | `dummy` | Wajib sama dengan status server `dummy`; ketidakcocokan akan menggagalkan build maupun startup container. |
| `SPARTA_APP_BASE_PATH` | Ya (build & runtime) | `/pengujian` | Sub-path mount server (`proxy.ts`, healthcheck, API redirects, cookie `path=/pengujian`). |
| `NEXT_PUBLIC_APP_BASE_PATH` | Ya (build & runtime) | `/pengujian` | Sub-path mount klien (`next.config.mjs` `basePath`, helper `withAppBasePath`). Wajib persis sama dengan `SPARTA_APP_BASE_PATH`. |
| `NEXT_PUBLIC_APP_URL` / `APP_BASE_URL` | Ya (build & runtime) | `https://siaga.sparta-alfamart.web.id/pengujian` | URL kanonik publik Ekosistem Dummy. |
| `SPARTA_DUMMY_DATABASE_URL` | Ya (runtime) | `postgresql://siaga_dummy_app:<STRONG_DUMMY_APP_PASSWORD>@<INTERNAL_POSTGRES_HOST>:5432/siaga_dummy?sslmode=disable` | Koneksi PostgreSQL privat khusus runtime dummy dengan role non-DDL `siaga_dummy_app`. |
| `SPARTA_DUMMY_JWT_SECRET` | Ya (runtime, >= 32 karakter) | `<RANDOM_DUMMY_JWT_SECRET_MIN_32_CHARS>` | Secret JWT & enkripsi token AES-256-GCM dummy; dilarang sama dengan `JWT_SECRET` aktual. |
| `SPARTA_DUMMY_PRIVATE_STORAGE_ROOT` | Ya (runtime, path absolut) | `/app/storage-dummy` | Volume penyimpanan foto/dokumen dummy terpisah; dilarang tumpang tindih dengan `/app/storage`. |
| `SPARTA_AUTONOMOUS_WORKER_ENABLED` | Ya (harus `false`) | `false` | Startup (`supervise-web-worker.mjs`) dan healthcheck (`health-combined.mjs`) menolak keras jika bernilai `true` pada mode dummy. |

### 6A. Google Drive pada Ekosistem Dummy

Production menyimpan file laporan di root bersama `DOKUMEN SPARTA` (dipakai juga oleh modul SPARTA lain) dengan struktur `<CABANG>/SIAGA/<No. Laporan> - <Nama Lokasi>/{01 Pemeriksaan, 02 Kesiapan Kerja, 03 Progres, 04 Milestone}` dan `<No. Laporan> - Laporan Final.pdf` di folder laporan.

Kedelapan cabang dummy (`BANJARMASIN`, `BATAM`, `CIANJUR`, `GORONTALO`, `LOMBOK`, `MANADO`, `PALEMBANG`, `SIDOARJO`) adalah nama cabang asli yang sudah ada sebagai folder di `DOKUMEN SPARTA`. Karena itu:

| Variabel | Nilai untuk Dummy | Keterangan |
|---|---|---|
| `GOOGLE_DRIVE_ROOT_FOLDER_ID_DUMMY` | Kosong (disarankan di tahap awal) atau ID folder `SIAGA PENGUJIAN` | Kosong: file dummy tetap di volume `/app/storage-dummy` (status `PENDING`/lokal). Bila diisi, folder harus berada **di luar** `DOKUMEN SPARTA`, bukan folder cabang atau subfolder root Production. |
| `GOOGLE_DRIVE_ROOT_FOLDER_ID` | Jangan diisi | Root Production tidak pernah dipakai dummy. `getDriveConfig()` menolak Drive bila root dummy sama dengan root ini. |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` / `GOOGLE_REFRESH_TOKEN` | Kosong, kecuali Drive dummy memang diaktifkan | Refresh token akun Google perusahaan memberi akses tulis ke seluruh Drive perusahaan. Bila Drive dummy diaktifkan, sebaiknya gunakan akun Google terpisah. |

Guard kode hanya membandingkan ID root, sehingga tidak dapat mendeteksi root dummy yang diisi dengan ID folder cabang asli. Penempatan root dummy di luar `DOKUMEN SPARTA` adalah pengaman utamanya.

> **Validasi Fail-Closed Otomatis (`lib/runtime-env-consistency.mjs`):** `next.config.mjs`, `lib/runtime-config.ts`, `instrumentation.ts`, `scripts/supervise-web-worker.mjs`, dan `scripts/health-combined.mjs` langsung menolak startup (`exit 1`) bila `SPARTA_ENVIRONMENT`/`APP_ENV` bertentangan dengan `NEXT_PUBLIC_SPARTA_ENVIRONMENT`, bila `SPARTA_APP_BASE_PATH` berbeda atau parsial terhadap `NEXT_PUBLIC_APP_BASE_PATH`, bila actual dipaksa memakai `/pengujian`, atau bila `SPARTA_AUTONOMOUS_WORKER_ENABLED=true` pada mode dummy.

---

## 7. Status Subpath `/pengujian` & Isolasi PWA (Keputusan Arsitektur Final)

**Keputusan Arsitektur Final (Fix):**
- **Production Aktual:** `https://siaga.sparta-alfamart.web.id` (mount root `/`)
- **Production Dummy:** `https://siaga.sparta-alfamart.web.id/pengujian` (mount subpath `/pengujian`)
- Tidak menggunakan subdomain baru; tetap satu codebase & repository dengan dua container Docker terpisah dan dua database terpisah (`siaga` vs `siaga_dummy`).

**Status Penyelesaian Kode Aplikasi:**
1. **Routing Subpath `/pengujian` (Selesai di Codebase):**
   - Seluruh pemanggilan klien `fetch("/api/...")`, `window.open`, `window.location`, tautan ekspor PDF/ZIP, preview/download dokumen milestone & readiness, foto progress/inspeksi/avatar, ikon aplikasi (`app/layout.tsx`, `lib/desktop-notification.tsx`), logo `<Image src="/brand/...">`, serta redirect `app/api/incidents/[id]/export/pdf/route.ts` telah dimigrasikan secara kontekstual memakai `withAppBasePath(...)` dari `lib/app-base-path.ts` (tanpa double-prefix `/pengujian/pengujian` dan tetap mempertahankan passthrough root `/` untuk Production actual).
2. **Isolasi PWA & Upgrade `v2` -> `v3` (Selesai di Codebase, Memerlukan Urutan Rollout Production):**
   - `public/sw.js` (`SW_VERSION = "v3"`, cache `sparta-siaga-static-v3`) mengecualikan `/pengujian`, `/pengujian/*`, dan request ber-referrer `/pengujian/*` pada event `fetch`, melewati tab `/pengujian` pada event `push` dan `notificationclick`, menghapus cache lama (`sparta-siaga-static-v2`) pada `activate`, serta mendukung pesan `SKIP_WAITING` dan `SPARTA_SW_PING`.
   - `components/pwa/pwa-register.tsx` memperbarui worker actual secara agresif (`updateViaCache: "none"`, `registration.update()`, `SKIP_WAITING`), sementara `DummySwUpdateNudge` pada halaman dummy **tidak pernah** mendaftarkan atau mencabut registrasi PWA actual — hanya memicu `reg.update()` pada registrasi root jika masih ada worker lama.
   - **Risiko Transisi Same-Origin (Prasyarat Rollout):** Karena actual dan dummy berbagi domain `siaga.sparta-alfamart.web.id`, browser pengguna yang pernah memasang PWA dengan `sw.js` `v2` lama akan tetap mencegat navigasi `/pengujian` **sampai image Production aktual yang membawa `public/sw.js` `v3` ter-deploy lebih dahulu** dan browser menerima pembaruan `v3`.

---

## 8. Panduan Deployment Dokploy, Docker, Reverse Proxy, & Jaringan Privat PostgreSQL

### A. Pemisahan Build Image & Storage Volume (Actual vs Dummy)

Image Production dibangun dari [Dockerfile](../../Dockerfile) yang sama dengan argumen build terpisah (`ARG` non-rahasia). [.dockerignore](../../.dockerignore) dan `Dockerfile` memastikan `scratch/`, `*.credentials.local`, `database/dummy/` (termasuk `siaga_dummy_seed.sql`), dan `public/uploads/` **tidak pernah** masuk ke image container.

1. **Container Production Actual (Mount `/`):**
   - **Build Args:**
     ```env
     SPARTA_ENVIRONMENT=production
     APP_ENV=production
     NEXT_PUBLIC_SPARTA_ENVIRONMENT=production
     SPARTA_APP_BASE_PATH=
     NEXT_PUBLIC_APP_BASE_PATH=
     NEXT_PUBLIC_APP_URL=https://siaga.sparta-alfamart.web.id
     PRIVATE_STORAGE_ROOT=/app/storage
     SPARTA_DUMMY_PRIVATE_STORAGE_ROOT=
     ```
   - **Volume Mount:** `/var/lib/sparta-siaga/storage` -> `/app/storage`
   - **Runtime Env Utama:** `NODE_ENV=production`, `APP_ENV=production`, `SPARTA_ENVIRONMENT=production`, `NEXT_PUBLIC_SPARTA_ENVIRONMENT=production`, `DATABASE_URL=.../siaga`, `JWT_SECRET=...`, `SPARTA_INTERNAL_WORKER_SECRET=...`, `PRIVATE_STORAGE_ROOT=/app/storage`, plus VAPID/SMTP/AHO/Portal actual.
   - **Healthcheck Otomatis:** `http://127.0.0.1:3004/api/health/live`

2. **Container Production Dummy (Mount `/pengujian`):**
   - **Build Args:**
     ```env
     SPARTA_ENVIRONMENT=dummy
     APP_ENV=dummy
     NEXT_PUBLIC_SPARTA_ENVIRONMENT=dummy
     SPARTA_APP_BASE_PATH=/pengujian
     NEXT_PUBLIC_APP_BASE_PATH=/pengujian
     NEXT_PUBLIC_APP_URL=https://siaga.sparta-alfamart.web.id/pengujian
     PRIVATE_STORAGE_ROOT=
     SPARTA_DUMMY_PRIVATE_STORAGE_ROOT=/app/storage-dummy
     ```
   - **Volume Mount:** `/var/lib/sparta-siaga-dummy/storage` -> `/app/storage-dummy` (terpisah dari volume actual).
   - **Runtime Env Wajib (Dummy Only — DILARANG memasukkan secret actual):**
     ```env
     NODE_ENV=production
     PORT=3004
     APP_ENV=dummy
     SPARTA_ENVIRONMENT=dummy
     NEXT_PUBLIC_SPARTA_ENVIRONMENT=dummy
     SPARTA_APP_BASE_PATH=/pengujian
     NEXT_PUBLIC_APP_BASE_PATH=/pengujian
     APP_BASE_URL=https://siaga.sparta-alfamart.web.id/pengujian
     NEXT_PUBLIC_APP_URL=https://siaga.sparta-alfamart.web.id/pengujian
     SPARTA_DUMMY_DATABASE_URL=postgresql://siaga_dummy_app:<STRONG_DUMMY_APP_PASSWORD>@<INTERNAL_POSTGRES_HOST>:5432/siaga_dummy?sslmode=disable
     SPARTA_DUMMY_JWT_SECRET=<RANDOM_DUMMY_JWT_SECRET_MIN_32_CHARS>
     SPARTA_DUMMY_PRIVATE_STORAGE_ROOT=/app/storage-dummy
     SPARTA_AUTONOMOUS_WORKER_ENABLED=false
     SPARTA_AUTONOMOUS_WEATHER_ALERTS=false
     ```
   - **Dilarang Disuntikkan ke Container Dummy:** `DATABASE_URL`, `JWT_SECRET`, `SESSION_SECRET`, `SPARTA_INTERNAL_WORKER_SECRET`, `SMTP_PASS`, `VAPID_PRIVATE_KEY`, `MAINTENANCE_AHO_DATABASE_URL`, `SPARTA_PROVISIONING_SECRET`.
   - **Healthcheck Otomatis (`scripts/health-combined.mjs`):** `http://127.0.0.1:3004/pengujian/api/health/live`

### B. Konfigurasi Reverse Proxy Dokploy (Traefik — TANPA StripPrefix)

Karena Next.js container Dummy dikompilasi dengan `basePath: "/pengujian"`, container mengharapkan seluruh request tetap membawa prefix `/pengujian` (mis. `/pengujian/login`, `/pengujian/api/auth/login`, `/pengujian/_next/static/...`). **Jangan menggunakan middleware `StripPrefix` pada Traefik maupun `rewrite` pemotong prefix pada Nginx.**

- **Router 1 — Dummy Ecosystem (Prioritas Lebih Tinggi, mis. `priority=100`):**
  - Rule Traefik: `Host(\`siaga.sparta-alfamart.web.id\`) && (Path(\`/pengujian\`) || PathPrefix(\`/pengujian/\`))`
  - Service target: container `sparta-siaga-dummy` port `3004`
  - TLS: `websecure` (Let's Encrypt / sertifikat domain existing)
  - Middleware pemotong path: **TIDAK ADA** (teruskan path `/pengujian` utuh).
- **Router 2 — Production Actual (Prioritas Default, mis. `priority=10`):**
  - Rule Traefik: `Host(\`siaga.sparta-alfamart.web.id\`)`
  - Service target: container `sparta-siaga` (actual) port `3004`
  - TLS: `websecure`

*(Jika memakai Nginx custom di depan Dokploy, gunakan `location = /pengujian` dan `location ^~ /pengujian/` dengan `proxy_pass http://<dummy_upstream>;` tanpa URI trailing slash pada `proxy_pass` agar prefix `/pengujian` tetap utuh.)*

### C. Koneksi Jaringan Privat PostgreSQL Dokploy (Tanpa Ekspos Port 5432 Publik)

1. **Jangan** mempublikasikan port `5432` PostgreSQL ke host publik/internet.
2. Sambungkan service container **Dummy** ke **internal Docker network Dokploy** yang sama dengan service PostgreSQL (mis. network bridge internal tempat service PostgreSQL berada).
3. Di `SPARTA_DUMMY_DATABASE_URL`, arahkan host ke **nama service internal PostgreSQL Dokploy** pada jaringan privat tersebut (bukan IP publik `103.127.99.241` melalui internet).
4. Perbarui aturan `pg_hba.conf` oleh DBA agar selain `127.0.0.1/32` (`localhost`), koneksi dari **subnet Docker internal container Dummy** hanya diizinkan ke `siaga_dummy` dengan `siaga_dummy_app` dan tetap ditolak untuk `siaga`:
   ```conf
   # Izinkan runtime container Dummy di subnet internal Dokploy HANYA ke siaga_dummy
   host    siaga_dummy     siaga_dummy_app         <DOKPLOY_INTERNAL_SUBNET_CIDR>    scram-sha-256
   # Tolak akses lintas database untuk role dummy dari jaringan manapun
   host    all             siaga_dummy_app         all                               reject
   host    all             siaga_dummy_migrator    all                               reject
   ```
   Setelah perubahan, jalankan `SELECT pg_reload_conf();` dan verifikasi kembali dengan `check-dummy-isolation`.

### D. Urutan Rollout Wajib & Sisa Blocker Operasional

**Urutan Rollout Wajib:**
1. Deploy update Production Actual ke Dokploy lebih dahulu agar `public/sw.js` (`v3` dengan pengecualian `/pengujian`) aktif melayani origin `https://siaga.sparta-alfamart.web.id`.
2. Pastikan `pg_hba.conf` + jaringan Docker privat PostgreSQL untuk `siaga_dummy_app` siap.
3. Build & jalankan container Dummy (`/pengujian`) dan aktifkan rule Traefik `/pengujian` (tanpa StripPrefix).
4. Lakukan uji smoke langsung di browser pada tab normal & PWA terinstal: verifikasi `/` tetap terisolasi dengan actual, `/pengujian/login` berhasil memakai akun dummy, cookie `siaga_dummy_session` memiliki `path=/pengujian`, tab `/pengujian` tidak menerima push/cache SW `v3`, dan seluruh fitur CRUD/PDF/evidence berjalan pada `/pengujian/api/...`.

**Sisa Blocker sebelum aktivasi publik penuh:**
- Deployment `public/sw.js` `v3` ke Production Actual belum dieksekusi (risiko browser dengan cache SW `v2` lama sampai rollout actual dilakukan).
- Provisioning container Dummy di Dokploy (volume `/app/storage-dummy`, runtime env & build args, aturan Traefik tanpa StripPrefix, dan aturan `pg_hba.conf` untuk subnet Docker internal container Dummy) belum dijalankan karena perubahan saat ini masih sebatas repositori `dev`.
- Verifikasi interaktif live di browser/Dokploy (uji E2E end-to-end dengan PostgreSQL `siaga_dummy` Dokploy dan Service Worker browser nyata) perlu dilakukan saat staging/rollout Dokploy.
- Worker monitoring gempa otomatis khusus dummy tetap dinonaktifkan (`SPARTA_AUTONOMOUS_WORKER_ENABLED=false`) hingga diputuskan pada tahap terpisah.

---

## 9. Panduan Uji Lokal Terisolasi (Mock / PostgreSQL Dummy Lokal)

1. Jalankan seluruh suite pengujian offline (tanpa koneksi database perusahaan):
   ```bash
   pnpm exec tsx --test tests/dummy-runtime-isolation.test.ts tests/dummy-ecosystem.test.ts tests/dev-readonly-environment.test.ts tests/dummy-subpath-pwa-docker.test.ts
   node --test tests/sparta-migration-safety.test.mjs
   ```
2. Pengujian build ganda Next.js secara lokal (gunakan placeholder non-rahasia tanpa database live):
   - Build actual (`NEXT_PUBLIC_SPARTA_ENVIRONMENT=production`, `SPARTA_ENVIRONMENT=production`, `NEXT_PUBLIC_APP_BASE_PATH=""`, `SPARTA_APP_BASE_PATH=""`).
   - Build dummy (`NEXT_PUBLIC_SPARTA_ENVIRONMENT=dummy`, `SPARTA_ENVIRONMENT=dummy`, `NEXT_PUBLIC_APP_BASE_PATH=/pengujian`, `SPARTA_APP_BASE_PATH=/pengujian`).
3. Daftar kredensial akun dummy lokal tetap tersimpan di `scratch/siaga-dummy-accounts.credentials.local` (gitignored; jangan dicetak di terminal atau log).
