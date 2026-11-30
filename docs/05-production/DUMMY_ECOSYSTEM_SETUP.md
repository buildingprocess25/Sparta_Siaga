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
- **Selesai:** Database `siaga_dummy` (owner `siaga_dummy_migrator`), role `siaga_dummy_migrator` & `siaga_dummy_app` (non-superuser, password unik, `LOGIN`), pembatasan `pg_hba.conf` localhost-only + penolakan akses ke database aktual `siaga`, `02_configure_dummy_privileges.sql`, migration `001`–`017` (`17` migration terpasang, `38` tabel), dan `04_post_migration_grant_app_role.sql` (`siaga_dummy_app` tanpa hak `CREATE` dan read-only pada `sparta_schema_migrations`).
- **Langkah berikutnya:** Eksekusi manual offline SQL seeding bundle [siaga_dummy_seed.sql](../../database/dummy/bundles/siaga_dummy_seed.sql) melalui Beekeeper Studio atau `psql`, lalu verifikasi hasil seeding.

### Langkah 1–3 (Referensi Script Awal DBA — Sudah Dijalankan di Dokploy)

1. `psql -d postgres -f database/dummy/01_create_roles_and_database.sql`
2. `psql -d siaga_dummy -f database/dummy/02_configure_dummy_privileges.sql`
3. `psql -d siaga -f database/dummy/03_harden_actual_db_isolation.sql` + aturan `reject` di `pg_hba.conf` + `SELECT pg_reload_conf();` (**jangan** jalankan `REVOKE CONNECT ON DATABASE siaga FROM PUBLIC` pada Production).

### Langkah 4 — Generate & Verifikasi Offline SQL Migration Bundle (`001`–`017`)

Bundle SQL tunggal dihasilkan secara offline dari `loadMigrationFiles()` dan `DEFERRED_MIGRATIONS` ([migrate-production.mjs](../../scripts/migrate-production.mjs)):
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
   SELECT COUNT(*) AS applied_count FROM public.sparta_schema_migrations; -- harus 17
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
- Lokasi bundle SQL: [siaga_dummy_seed.sql](../../database/dummy/bundles/siaga_dummy_seed.sql)
- Lokasi file kredensial (gitignored, hanya lokal): `scratch/siaga-dummy-accounts.credentials.local`
- Regenerasi / validasi offline:
  ```bash
  pnpm dummy:bundle:seed
  pnpm dummy:bundle:seed:check
  ```
- Pengaman di dalam bundle:
  - Transaksi atomik tunggal `BEGIN;` diikuti langsung oleh `SET LOCAL ROLE siaga_dummy_migrator;` (sehingga dapat dijalankan langsung di Beekeeper menggunakan koneksi administrator existing maupun langsung sebagai `siaga_dummy_migrator`) dan ditutup `COMMIT;`.
  - Guard wajib sebelum perubahan data: memastikan `current_database() = 'siaga_dummy'`, `current_user = 'siaga_dummy_migrator'`, non-superuser, serta memverifikasi tepat 17 migration `001`–`017` dan checksum SHA-256 pada `public.sparta_schema_migrations`.
  - Idempotent (`ON CONFLICT ... DO UPDATE`, mempertahankan `password_hash` existing lewat `COALESCE`) dan bebas `DELETE`/`TRUNCATE`/`DROP`.
  - Validasi integritas sebelum `COMMIT;` (memastikan tepat `30` toko `DMY001`–`DMY030` pada `8` cabang, `57` akun tanpa `System Admin` dengan `57` hash bcrypt unik, dan `50` `role_permissions`; jika meleset, seluruh transaksi otomatis `ROLLBACK`).

#### Cara Eksekusi di Beekeeper Studio

1. Buka koneksi PostgreSQL ke database `siaga_dummy` (menggunakan koneksi administrator existing atau `siaga_dummy_migrator` via SSH tunnel `127.0.0.1`).
2. Buka / salin seluruh isi [siaga_dummy_seed.sql](../../database/dummy/bundles/siaga_dummy_seed.sql) ke SQL Editor Beekeeper Studio tanpa modifikasi manual.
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
| **`001`–`017`** | **Diterapkan** | Mencukupi seluruh tabel inti operasional SIAGA (`stores`, `users`, `incidents`, `notification_logs`, `report_instructions`, `estimations`, `report_estimation_routes`, `report_progress_updates`, `report_progress_photos`, `role_permissions`, `user_permission_overrides`, `permission_audit_logs`, `earthquake_events`, `report_distributions`, `report_completion_approvals`, `report_completion_approval_history`, `report_milestones`, `integration_api_keys`, `integration_sync_logs`, `facilities`, `facility_import_runs`, `facility_audit_logs`, `earthquake_source_events`, `earthquake_reconciliation_cases`, `incident_pic_history`, `incident_repair_links`, `earthquake_reconciliation_audit`, `incident_repair_link_history`, `user_sessions`, `system_settings`, `system_audit_logs`, `report_approval_outbox`, `earthquake_shakemaps`, `earthquake_facility_intensities`). |
| **3 Tabel Runtime Non-Portal** (`user_push_subscriptions`, `push_event_deliveries`, `store_sync_history`) | **Disiapkan di `04_post_migration_grant_app_role.sql`** | Sebelumnya dibuat lazy via `CREATE TABLE IF NOT EXISTS` di runtime; dibuat eksplisit saat provisioning agar role non-DDL `siaga_dummy_app` tidak gagal atau perlu hak `CREATE`. |
| **`018_user_sync_metadata_and_sso_status.sql`** | **Deferred** | Kolom `sso_status`, `secondary_branches`, `multi_roles`, `sync_metadata` hanya dipakai oleh jalur Portal SSO/sync (`lib/sso-service.ts`, `lib/user-sync-service.ts`, `lib/auth.ts`). `lib/user-db.ts` membaca `row.sso_status` dengan aman (`!== undefined ? ... : null`) dan `quick-login` mengecek kolom via `information_schema.columns`. |
| **`020_sparta_user_provisioning_stage.sql`** | **Deferred** | Tabel `sparta_provisioning_state` & kolom `last_provisioned_at` / `pending_portal_branch` hanya dipakai oleh `lib/sparta-provisioning.ts` saat endpoint provisioning Portal diaktifkan. `lib/user-db.ts` membaca dengan aman sebagai `null`. |
| **`021_sparta_master_conversion_stage.sql`** | **Deferred** | Tabel `sparta_master_branches` / `sparta_master_sync_state` dan kolom `branch_code` / `is_active` / `master_source` seluruhnya di-gate oleh `SPARTA_BRANCH_MASTER_ENABLED=true` atau `STORE_MASTER_SOURCE=portal`. Saat flag tetap `false` / non-`portal`, seluruh query runtime memakai `cabang`/`branch` existing. |

**Catatan untuk Tahap 2 (Runtime Dummy Login & App):** Helper lazy-DDL `ensure*Table()` di `lib/*` (`session-service.ts`, `completion-approval-service.ts`, `milestone-service.ts`, `progress-service.ts`, `estimation-service.ts`, `estimation-db.ts`, `distribution-service.ts`, `integration-auth.ts`, `web-push-service.ts`, `google-sheets-sync.ts`) akan dievaluasi di Tahap 2 agar melewati `CREATE TABLE` ketika tabel sudah ada (`to_regclass`) sehingga `siaga_dummy_app` tetap berjalan mulus tanpa hak DDL `CREATE`.

---

## 4. Master Data Dummy & Persiapan Tahap Berikutnya

- **Fixture tunggal:** [stores-dummy.csv](../../data/dummy/stores-dummy.csv) & [dummy-master-fixture.ts](../../lib/dummy/dummy-master-fixture.ts) — 8 cabang, 30 toko (`DMY001`–`DMY030`), 57 akun (`7` role cabang × `8` cabang + `1` `dummy.ho.admin` bukan `System Admin`).
- **Referensi Google Drive (`sparta-engineering`):** `sparta-engineering/lib/google-drive/client.ts`, `cdn-client.ts`, `hierarchy-policy.ts`, `lib/storage/drive-photo-service.ts`, dan `lib/reports/drive-pdf-service.ts` — memakai konfigurasi Google OAuth existing yang sama, dengan pemisahan total `rootFolderId` antara SIAGA aktual dan SIAGA dummy.
- **Spreadsheet master toko:** ID `1wvweYqTkS4PA1WKXARRn-vubv7qn6lqISHiSdKSZKcg`, GID `1609640061` (diimplementasikan setelah Tahap 1).
- **Master foto existing toko:** Ditunda sampai proses download & upload selesai.
