# SPARTA SIAGA ↔ Portal SPARTA — Master Context Integrasi

**Diperbarui:** 2 Desember 2026
**Status pekerjaan:** **AKTIF (prioritas utama sejak 2 Desember 2026)** untuk tahap user: SSO login + provisioning. Master cabang, toko, dan fasilitas tetap ditunda.
**Basis pemeriksaan:** `sparta-siaga` branch `dev` @ `67de21d`, `origin/main` @ `01a3655`, `login-sparta` branch `master` @ `976ecc5` (dibaca read-only; dinyatakan pengguna sama dengan Production Portal).

Kode SIAGA untuk login SSO dan provisioning user sudah ditulis dan lulus tes lokal. Belum ada bagian provisioning yang berjalan di Production. Login SSO di Production masih memakai versi lama, dan migration `018`/`020`, deploy receiver, serta prasyarat di Portal belum dilakukan.

Dokumen ini adalah titik masuk. Detail ada di dokumen yang dirujuk di bagian [Referensi](#13-referensi); isinya tidak disalin ulang di sini.

---

## 1. Tujuan

Portal SPARTA menjadi satu-satunya tempat data user dikelola. Perubahan user di Portal (tambah, ubah identitas, ganti role, pindah cabang, cabut akses, nonaktif) langsung diterapkan di SIAGA tanpa admin menambah atau mengubah user secara terpisah di SIAGA.

Prioritas yang disampaikan pengguna (2 Desember 2026):

1. **Sekarang:** integrasi user (SSO login + provisioning).
2. **Nanti:** master cabang, master toko, master fasilitas.

SIAGA tetap memiliki database operasional sendiri. Integrasi tidak memindahkan data operasional ke Portal.

## 2. Kepemilikan data

| Dikelola Portal | Dikelola SIAGA |
|---|---|
| Identitas: `spartaUserId`, NIK (`employeeId`), nama, email | `role_permissions` (Hak Akses Role) |
| Akses modul SIAGA (grant / revoke) | `user_permission_overrides` (Akses Khusus User) |
| Role modul SIAGA (katalog 8 role) | Laporan, histori insiden, snapshot lokasi |
| Status akun (aktif / nonaktif) | Data gempa, notifikasi, konfigurasi operasional fasilitas |
| Cabang user | Akun `SYSTEM_ADMIN` darurat lokal |
| *Nanti:* master cabang, toko, fasilitas | `branch_emergency_contact`, `auto_report_enabled`, `mapping_verified_*` |

`scope` (`HO` / `BRANCH`) tidak dikirim Portal. SIAGA menurunkannya dari role: `admin` → `HO`, role lain → `BRANCH`.

## 3. Lima mekanisme yang sering tertukar

| Mekanisme | Arah | Fungsi | Status |
|---|---|---|---|
| **SSO login** | Portal → SIAGA, saat user membuka modul | Membuktikan identitas, lalu SIAGA membuat sesi lokal | **Live** (versi lama di `main`); versi baru di `dev` |
| **Provisioning user** | Portal → SIAGA, saat admin Portal mengubah data | Membuat, mengubah, menonaktifkan akun tanpa menunggu login | Kode di `dev`; **belum live** |
| **Sinkronisasi role** | Portal → SIAGA lewat `access.granted` | Role SIAGA mengikuti Portal | Kode di `dev`; katalog role Portal **kosong** |
| **Status grant** | Portal → SIAGA lewat `access.revoked` / `user.deactivated` | Akses dicabut, sesi diputus | Kode di `dev`; belum live |
| **Sinkronisasi master** | SIAGA menarik dari `/v1/master/*` | Cabang, toko, fasilitas | Cabang & toko di `dev`, terkunci flag; fasilitas belum ada. **Di luar prioritas sekarang** |

## 4. Alur

### 4.1 SSO login

1. User login di Portal, lalu memilih SIAGA.
2. Portal mengarahkan browser ke `https://siaga.sparta-alfamart.web.id/auth/sso/callback?token=<launch token>` (sekali pakai, TTL 2 menit).
3. SIAGA memanggil `POST <SPARTA_API_URL>/v1/sso/exchange` dengan `moduleId: "siaga"`.
4. SIAGA memastikan `access` berisi `siaga`, lalu mencari user lokal.
5. Jika cocok dan aktif, SIAGA menerbitkan cookie sesi dan mengarahkan ke dashboard.

Urutan pencarian user:

| Versi | Urutan | Lokasi |
|---|---|---|
| `main` (Production) | email **ATAU** NIK **ATAU** `external_user_id`, tanpa prioritas | `lib/sso-service.ts` di `origin/main` |
| `dev` | `external_user_id` (= `spartaUserId`) → NIK → email, sesuai kontrak Portal | [lib/sparta-identity.ts](../../lib/sparta-identity.ts), [lib/sso-service.ts](../../lib/sso-service.ts) |

SSO login tidak membuat akun. User yang belum ada di SIAGA ditolak (`USER_NOT_FOUND`). Pembuatan akun hanya terjadi lewat provisioning.

### 4.2 Provisioning user

1. Admin Portal mengubah user. Portal mencatat event dan worker Portal mengirimnya.
2. Portal memanggil `POST https://siaga.sparta-alfamart.web.id/internal/sparta/provision` dengan header `x-sparta-event-id`, `x-sparta-timestamp`, `x-sparta-signature`.
3. SIAGA memverifikasi HMAC-SHA256 dari raw body (toleransi 300 detik) memakai `SPARTA_PROVISIONING_SECRET`.
4. SIAGA mengunci per user, mengabaikan event yang lebih lama dari checkpoint (`sparta_provisioning_state`, `users.last_provisioned_at`), lalu menerapkan perubahan.
5. Balasan 2xx berarti selesai. 5xx/408/429 dicoba ulang Portal. 4xx lain menjadi `FAILED` di Portal dan perlu dikirim ulang admin.

Receiver: [app/internal/sparta/provision/route.ts](../../app/internal/sparta/provision/route.ts), logika: [lib/sparta-provisioning.ts](../../lib/sparta-provisioning.ts). `proxy.ts` meloloskan `POST` ke path ini tanpa cookie. Di mode dummy receiver membalas `403`.

## 5. Perilaku per event (kode `dev`)

Pemicu sisi Portal diambil dari `apps/api/src/modules/users/users.service.ts`.

| Aksi admin Portal | Event | Perilaku SIAGA | Sesi lama |
|---|---|---|---|
| Buat user dengan akses SIAGA | `access.granted` | Akun baru `usr_sparta_<uuid>`, `source='SPARTA'`, `ACTIVE`, tanpa password lokal; role dari Portal, scope diturunkan | – |
| Beri akses / **ganti role** SIAGA | `access.granted` | Role dan scope **ditimpa** dengan nilai Portal; akun diaktifkan lagi bila nonaktif | Dicabut bila ada perubahan |
| Ganti nama / email / NIK | `user.updated` | Identitas diperbarui; NIK tidak ditimpa `null` (`COALESCE`); role dan scope **tidak** diubah | Dicabut bila status berubah |
| **Pindah cabang** | `user.updated` atau `access.granted` | Jika cabang Portal sama dengan cabang SIAGA (nama sama, atau keduanya merujuk ke kode Portal yang sama lewat alias), cabang tetap. Jika berbeda, user dipindah ke satu-satunya cabang SIAGA yang cocok. Tanpa padanan tunggal: `422 LEGACY_BRANCH_MAPPING_REQUIRED`, event `FAILED` di Portal, data tidak berubah. Portal mengirim cabang kosong: cabang lama tetap | Dicabut bila cabang berubah |
| Cabut akses SIAGA | `access.revoked` | `status='INACTIVE'`, `sso_status='BLOCKED'`; data dan histori tetap | Dicabut |
| Nonaktifkan user | `user.deactivated` | Sama dengan cabut akses | Dicabut |
| Event untuk user tidak dikenal (cabut/nonaktif) | apa pun | `200 {"result":"ignored","reason":"unknown_user"}` | – |
| Event untuk akun `SYSTEM_ADMIN` darurat lokal | apa pun | `200 ignored/protected_system_admin` | – |

Event pertama untuk akun lama ber-`source='SPARTA_SSO'` mengubah `source` menjadi `SPARTA`, dan perubahan itu dihitung sebagai perubahan akses. Akibatnya, replay awal akan mencabut sesi semua akun tersebut satu kali, dan user perlu membuka SIAGA lagi dari Portal. Jadwalkan replay di luar jam sibuk.

Balasan gagal yang perlu dikenali:

| Kode | HTTP | Penyebab |
|---|---|---|
| `UNKNOWN_BUSINESS_ROLE` | 422 | Role bukan salah satu dari 8 role aktif. `USER` hanya diterima untuk akun lama yang sudah punya role SIAGA valid (role lokal dipertahankan) |
| `BRANCH_ASSIGNMENT_REQUIRED`, `LEGACY_BRANCH_MAPPING_REQUIRED` | 422 | Cabang Portal kosong atau tidak punya tepat satu padanan nama/alias di SIAGA |
| `IDENTITY_CONFLICT` | 409 | ID, NIK, atau email sudah dipakai akun lain |
| `PROVISIONING_SCHEMA_NOT_READY` | 503 | Migration `018`/`020` belum diterapkan |
| `DUMMY_EXTERNAL_SIDE_EFFECT_BLOCKED` | 403 | Dikirim ke instance dummy |

## 6. Keputusan bisnis yang berlaku

- Portal adalah sumber identitas dan akses modul. SSO login berbeda dari provisioning.
- Katalog role aktif SIAGA: `ADMIN`, `BM`, `BMC`, `BMS`, `BEC`, `BES`, `BBC`, `BBS`. `ADMIN` = Admin HO, **bukan** System Administrator.
- Role legacy (`ho_admin`, `gm_ho`, `sm_ho`), nonaktif (`tim_toko`, `rekanan`), dan `SYSTEM_ADMIN` tidak dapat diberikan lewat Portal.
- Manajemen user operasional dipusatkan di Portal. Menu Manajemen Pengguna SIAGA bersifat informasional, tetapi **Hak Akses Role** dan **Akses Khusus User** tetap dikelola di SIAGA.
- Akun lama dicocokkan lewat Portal ID → NIK → email. ID lokal dan histori laporan dipertahankan.
- Akun `SYSTEM_ADMIN` darurat lokal **boleh masuk lewat SSO** bila identitas Portal (mis. `siaga@admin.com`) hanya cocok dengan akun itu dan statusnya ACTIVE, tanpa ditautkan ke ID Portal atau diubah. Provisioning tetap mengabaikannya, sehingga Portal tidak bisa mengubah atau menonaktifkannya. (Koreksi 2 Des 2026: rilis provisioning sempat memblokir akun ini dari SSO, sehingga admin SIAGA tidak bisa masuk sama sekali di Production.)
- Tahap user dipisah dari tahap konversi cabang/toko. `SPARTA_BRANCH_MASTER_ENABLED=false` dan `STORE_MASTER_SOURCE` tidak `portal` sampai konversi disetujui.
- Migration `019` (gabungan lama) diarsipkan di `database/migrations-archive/` dan **tidak boleh** dijalankan.

Sumber keputusan terbaru: [SIAGA_SSO_ACTIVATION.md](./SIAGA_SSO_ACTIVATION.md) (menggantikan aturan scope manual dan role lokal di checklist 23 November).

## 7. Progres per lapisan

| Lapisan | Status | Bukti / catatan |
|---|---|---|
| Kode SSO + provisioning SIAGA | **Selesai di `dev`** | Receiver, identitas, proteksi admin darurat, pencabutan sesi |
| Tes otomatis | **Lulus (dilaporkan)** | 64 tes integrasi di checklist; 119/119 dilaporkan pada checkpoint integrasi. Belum diulang di sesi ini. Portal dan database hanya disimulasikan |
| Migration `018` + `020` di `siaga` | **Selesai (2 Des 2026)** | Dijalankan dari terminal container dengan `--include-user-stage` setelah backup dan preflight (tanpa ID Portal ganda). `001`–`017` APPLIED tanpa drift, `021` tetap PENDING/deferred |
| Deploy receiver ke Production | **Selesai (2 Des 2026)** | PR #11 dan PR perbaikan CI di-merge ke `main`; `POST /internal/sparta/provision` membalas `401 INVALID_SIGNATURE` untuk request tanpa tanda tangan, artinya receiver hidup dan `SPARTA_PROVISIONING_SECRET` terpasang |
| Aktivasi Portal → SIAGA | **Aktif (2 Des 2026)** | PR Portal #2 di-merge; migration `20261202100000_siaga_module_roles` diterapkan (satu-satunya yang tertunda); `set-provisioning-url.ts --module=SIAGA --apply` berhasil tanpa peringatan secret. **Uji lulus** dengan akun RIO FERDIAN: tiga event (beri, cabut, beri) terkirim; di SIAGA tetap BMS · PONTIANAK · ACTIVE · Terhubung SSO |
| Login admin SIAGA via SSO | **Pulih (2 Des 2026)** | Rilis sempat mengunci akun System Administrator darurat dari SSO. Diperbaiki di kode (PR #13) dan data: `users.external_user_id` akun `usr_sysadmin_01` diubah dari penanda lama `adm0001` menjadi ID Portal akun `siaga@admin.com` |
| Label "Grant: Belum Diverifikasi" | Sesuai rancangan | Portal tidak punya endpoint baca status grant; akses diverifikasi saat login SSO dan diperbarui oleh provisioning |
| Paket sisi Portal untuk SIAGA | **Selesai (PR #2)** | Working tree `login-sparta` (basis `master` @ `b8fb4da`): migration `20261202100000_siaga_module_roles`, `seed.ts`, `set-provisioning-url.ts`, `prisma/ops/provisioning-siaga.sql`, mock role, bagian "Role SIAGA" di kontrak, `sparta-siaga-sso-checklist.md`, entri `sisa-plan-sparta.md`. Mengikuti pola Building (`34af012`) |
| Role `USER` 563 akses lama di Portal | **Tidak lagi menghalangi** | Aturan transisi di SIAGA: `USER` untuk akun lama mempertahankan role lokal; rapikan bertahap lewat Manajemen User Portal |
| `provisioningUrl`, secret, worker Portal | **Belum terverifikasi** | Membutuhkan pemeriksaan DB/env Portal |
| Replay awal + uji satu user | **Belum** | – |
| Master cabang / toko | Kode di `dev`, terkunci flag | Di luar prioritas sekarang |
| Master fasilitas | Baru utility perbandingan | Portal belum punya model `Facility` ([SIAGA_FACILITY_PORTAL_READINESS.md](./SIAGA_FACILITY_PORTAL_READINESS.md)) |

Catatan Portal (per `login-sparta` @ `69c3f79`, 2 Desember 2026):

- **Konversi kode cabang Alfamart sudah diterapkan di Portal Production** (deploy-checklist 3.2–3.5): 59 cabang aktif, 71 nonaktif, 74 alias, dan 23.117 toko disalin ke master Portal. SIAGA tidak dikonfirmasi sebelumnya; risikonya diterima pengguna.
- Dampak ke SIAGA: login SSO yang live (`main`) tidak terpengaruh karena cabang dibaca dari database SIAGA, bukan dari payload. Receiver di `dev` memetakan cabang Portal lewat `/v1/master/branches` (kode, nama, alias), jadi cabang lama SIAGA yang sudah menjadi alias (mis. BALARAJA → CIKOKOL `KZ01`) tidak dianggap pindah.
- Cek baca database Portal Production (2 Desember 2026): `provisioningUrl` sudah terisi untuk BUILDING, MAINTENANCE, ENERGY, CARBONTRACK, dan VENDOR_PARTNERSHIP; **SIAGA masih NULL**. Worker provisioning Portal sudah aktif (ada event DELIVERED di empat modul), tanpa event PENDING atau FAILED. Belum ada satu pun event SIAGA. Aktivasi SIAGA cukup menambah `SPARTA_PROVISIONING_SECRET_SIAGA` dan mengisi URL; worker tidak perlu diubah.
- Paket SIAGA untuk Portal ada di branch `dev-noval` (`4f4957d`, belum di-push) dan menunggu PR ke `master`.

## 8. Blocker

1. **Katalog role SIAGA belum masuk Portal.** Draf sudah ada di working tree `login-sparta`; perlu commit, PR ke `master`, dan migration di database Portal. Masalah role `USER` untuk akun lama sudah diatasi lewat aturan transisi di SIAGA (keputusan pengguna 2 Desember 2026); akun baru tetap wajib role dari katalog.
2. **Rilis `dev` → `main` membawa pekerjaan lain.** `dev` juga berisi ekosistem dummy, routing `/pengujian`, dan Service Worker v3. Pengguna menyetujui rilis langsung ke Production (2 Desember 2026); urutan rollout Service Worker di [DUMMY_ECOSYSTEM_SETUP.md](./DUMMY_ECOSYSTEM_SETUP.md) §8D tetap berlaku.
3. **Data yang butuh keputusan bisnis:** 12 user dengan cabang berbeda, 1 akun `bms` LOCAL aktif tanpa pasangan Portal, nasib 21 akun LOCAL ([SIAGA_PORTAL_DATA_COORDINATION.md](./SIAGA_PORTAL_DATA_COORDINATION.md)). Sejak perbaikan pindah cabang, event untuk 12 user beda cabang akan `FAILED` (422) sampai cabangnya dibereskan di Portal; sebelumnya event diterima tetapi cabang lama dipertahankan diam-diam.

Selesai: perpindahan cabang untuk user lama kini diterapkan (bagian 5), diputuskan pengguna 2 Desember 2026.

## 9. Perbedaan dokumentasi dan kode

| Topik | Dokumentasi | Kode / sumber terbaru | Yang berlaku |
|---|---|---|---|
| Katalog role diterima | [SIAGA_PORTAL_CHECKLIST_2026-11-23.md](./SIAGA_PORTAL_CHECKLIST_2026-11-23.md): 11 role termasuk `ho_admin`, `gm_ho`, `sm_ho` | `initialProvisioningRole`: hanya 8 role selectable | Kode dan [SIAGA_SSO_ACTIVATION.md](./SIAGA_SSO_ACTIVATION.md) |
| User baru dari Portal | Checklist: menunggu admin SIAGA mengatur scope dan cabang | Langsung `ACTIVE`, scope diturunkan dari role | Kode dan dokumen aktivasi |
| Pengelola role | Kontrak Portal: role dari Portal hanya untuk awal; modul melapor perubahan lewat `/v1/admin/users/sync` | SIAGA menimpa role pada setiap `access.granted`. [lib/sparta-role-sync.ts](../../lib/sparta-role-sync.ts) (lapor ke `/sync`) **hanya dipakai di tes**, tidak dipanggil route mana pun | Role dikelola Portal. Pelaporan balik tidak diperlukan selama SIAGA tidak mengubah role sendiri |
| `user.updated` dan role | Kontrak: tidak boleh menimpa role | Role dan scope dipertahankan | Sesuai |
| Nilai `source` akun Portal | Audit: 563 akun `SPARTA_SSO` | Provisioning menulis `SPARTA`; keduanya dikenali sebagai akun Portal (`PORTAL_MANAGED_SOURCES`) | Sesuai, tetapi nilai akan bercampur sampai semua akun menerima event |
| Pindah cabang | Kontrak: `user.updated` memperbarui cabang. [SIAGA_SSO_ACTIVATION.md](./SIAGA_SSO_ACTIVATION.md) (sebelum 2 Des): cabang lama dipertahankan sampai konversi | Cabang dipindah lewat padanan nama/alias SIAGA | Kode terbaru |
| Environment UAT | [FINAL_ENVIRONMENT_ARCHITECTURE.md](./FINAL_ENVIRONMENT_ARCHITECTURE.md): tiga tingkat termasuk UAT | [DEVELOPMENT_ENVIRONMENTS.md](./DEVELOPMENT_ENVIRONMENTS.md): UAT dihapus | `DEVELOPMENT_ENVIRONMENTS.md` |
| Pemasangan katalog role | [SIAGA_SSO_ACTIVATION.md](./SIAGA_SSO_ACTIVATION.md): `scripts/sparta-siaga-bootstrap.ts --apply` meng-upsert `ModuleRole` dan `provisioningUrl` langsung ke DB Portal | Portal memasang katalog modul lain lewat migration Prisma (`20261123100000`, `20261130100000`, `20261130100200`) | **Perlu keputusan.** Master context melarang mutasi langsung DB Portal; gunakan bootstrap hanya untuk preview |

Catatan teknis kecil: `exchangeSpartaLaunchToken` memakai fallback `http://localhost:10000` bila `SPARTA_API_URL` kosong ([lib/sso-service.ts](../../lib/sso-service.ts)). Di Production, env yang terlewat membuat login gagal tanpa pesan yang jelas.

## 10. Snapshot audit

Angka berikut berasal dari audit sebelumnya, **bukan** data Production terkini:

- 584 user: 563 `SPARTA_SSO`, 21 `LOCAL`; 565 `ACTIVE`, 19 `INACTIVE`.
- 563 akses SIAGA di Portal ber-role `USER`; di SIAGA tercatat `bms` 431, `bmc` 54, `bm` 29, `bec` 25, `admin` 24.
- 545 akun punya NIK di SIAGA tetapi `employeeId` kosong di Portal.
- 19 akun LOCAL nonaktif cocok email dengan Portal; 1 `bms` LOCAL aktif tanpa pasangan; 1 `SYSTEM_ADMIN` darurat.
- 104 user beda cabang: 92 selesai lewat alias, 12 butuh keputusan.
- 21.550 toko aktif, 67 fasilitas.

Rincian: [SIAGA_PORTAL_DATA_COORDINATION.md](./SIAGA_PORTAL_DATA_COORDINATION.md).

## 11. Langkah berikutnya

Pembagian kerja sisi Portal (keputusan 2 Desember 2026): setiap pemegang modul menyiapkan bagian modulnya di Portal, termasuk pemegang SIAGA untuk katalog role, backfill, URL, dan secret SIAGA.

**SIAGA**
1. ~~Perbaiki perilaku pindah cabang untuk user lama~~ (selesai di `dev`, 2 Desember 2026).
2. Terapkan migration `018` + `020`, di database salinan dulu lalu di `siaga`; `021` tidak diperlukan untuk tahap user. Runner bawaan menunda keduanya, jadi pakai flag `--include-user-stage` (hanya membuka `018`/`020`; `019`/`021` tetap terkunci). Dijalankan admin dengan `DATABASE_URL` target di environment:

   ```powershell
   node scripts/migrate-production.mjs --status                              # baca ledger saja
   node scripts/migrate-production.mjs --include-user-stage --preflight-only # cek read-only, termasuk duplikat ID Portal
   node scripts/migrate-production.mjs --include-user-stage                  # terapkan 018 lalu 020
   ```

   `020` membuat index unik pada `users.external_user_id`; runner menolak menerapkannya bila ada ID Portal ganda. Kedua migration hanya menambah kolom, index, dan tabel, sehingga aman diterapkan sebelum maupun sesudah deploy kode baru. Selama belum diterapkan, receiver membalas `503 PROVISIONING_SCHEMA_NOT_READY` dan Portal mencoba ulang.
3. Rilis `dev` ke `main` mengikuti urutan rollout, lalu set `SPARTA_PROVISIONING_SECRET`, `SPARTA_API_URL`, dan `SPARTA_LOCAL_LOGIN_TRANSITION_ENABLED` sesuai kebijakan transisi.

**Portal (pemegang modul SIAGA, repo `login-sparta`)**
4. Commit draf paket SIAGA di `login-sparta` dan ajukan PR ke `master`; setelah di-merge, jalankan migration katalog di database Portal.
5. Rapikan role akses lama `USER` dan `employeeId` secara bertahap (tidak lagi memblokir replay).
6. Isi `provisioningUrl` dan `SPARTA_PROVISIONING_SECRET_SIAGA`, nyalakan `SPARTA_PROVISIONING_WORKER_ENABLED`.
7. Jawab `deploy-checklist.md` langkah 3.1: selama `021` belum dijalankan, konversi kode cabang Portal tidak mengubah akses SIAGA.

**Bersama**
8. Preview replay, uji satu user (tambah, ganti role, pindah cabang, cabut, sesi lama ditolak), lalu replay penuh sampai status `DELIVERED`.
9. Selesaikan data bisnis pada blocker 4.

## 12. Batasan untuk coding agent

Tanpa persetujuan eksplisit pengguna pada langkah tersebut, jangan mengakses database perusahaan, membaca file kredensial, mengubah `login-sparta`, menjalankan bootstrap dengan `--apply`, menjalankan migration atau sinkronisasi master, mengubah environment, mengaktifkan worker, commit, push, merge, atau deploy.

## 13. Referensi

| Dokumen | Isi |
|---|---|
| [SPARTA_SIAGA_MASTER_CONTEXT.md](./SPARTA_SIAGA_MASTER_CONTEXT.md) | Konteks seluruh project; §13 integrasi Portal |
| [SIAGA_SSO_ACTIVATION.md](./SIAGA_SSO_ACTIVATION.md) | Perilaku provisioning terbaru dan langkah penerapan |
| [SIAGA_PORTAL_CHECKLIST_2026-11-23.md](./SIAGA_PORTAL_CHECKLIST_2026-11-23.md) | Urutan tahap, pengunci migration, pemulihan drift `016`/`017` (sebagian tergantikan) |
| [SIAGA_PORTAL_DATA_COORDINATION.md](./SIAGA_PORTAL_DATA_COORDINATION.md) | Kebutuhan data dan backfill Portal |
| [SIAGA_FACILITY_PORTAL_READINESS.md](./SIAGA_FACILITY_PORTAL_READINESS.md) | Kesiapan master fasilitas |
| [DEVELOPMENT_ENVIRONMENTS.md](./DEVELOPMENT_ENVIRONMENTS.md) | Environment development yang berlaku |
| [FINAL_ENVIRONMENT_ARCHITECTURE.md](./FINAL_ENVIRONMENT_ARCHITECTURE.md) | Aturan SSO Production (bagian UAT sudah usang) |
| `login-sparta/docs/integration/module-sso-contract.md` | Kontrak resmi SSO dan provisioning Portal |
| `login-sparta/docs/plan/sisa-plan-sparta.md`, `deploy-checklist.md` | Rencana dan urutan deploy Portal |
