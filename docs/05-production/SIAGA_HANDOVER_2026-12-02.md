# SPARTA SIAGA — Handover Sesi 2 Desember 2026

Dokumen ini untuk melanjutkan pekerjaan di sesi AI baru (Claude Desktop, Claude Code, atau coding agent lain). Isinya posisi terakhir, keputusan yang diambil, dan pekerjaan berikutnya. Detail tidak diulang; ikuti rujukan.

**Urutan baca untuk AI baru:**
1. Dokumen ini.
2. [SPARTA_SIAGA_MASTER_CONTEXT.md](./SPARTA_SIAGA_MASTER_CONTEXT.md): project, business flow, aturan V1 + MMI, to-do list, guardrail. Beberapa status di dalamnya sudah diperbarui oleh dokumen ini (lihat bagian 2).
3. [SIAGA_PORTAL_INTEGRATION_MASTER_CONTEXT.md](./SIAGA_PORTAL_INTEGRATION_MASTER_CONTEXT.md): rincian integrasi Portal (SSO, provisioning, perilaku per event).

---

## 1. Ringkasan satu paragraf

SPARTA SIAGA adalah sistem monitoring bencana dan pengelolaan insiden Alfamart (Next.js + PostgreSQL, Dokploy). Pada 2 Desember 2026 prioritas dipindah dari worker dummy ke **integrasi user dengan Portal SPARTA (`login-sparta`)**, dan integrasi itu **sudah aktif dan teruji di Production**: user SIAGA kini dikelola di Portal, lalu perubahan (tambah, ganti role, pindah cabang, cabut akses) dikirim otomatis ke SIAGA. Rilis yang sama ikut membawa seluruh isi branch `dev` ke Production, termasuk kode ekosistem dummy dan Service Worker v3.

## 2. Status pekerjaan per 2 Desember 2026

| Area | Status | Catatan |
|---|---|---|
| **Integrasi user Portal (SSO + provisioning)** | **LIVE & teruji** | Uji: satu akun BMS cabang PONTIANAK, tiga event (beri, cabut, beri) terkirim, data SIAGA tetap benar |
| Login admin SIAGA via SSO | LIVE | Akun System Administrator darurat bisa masuk lewat akun Portal admin SIAGA; tetap kebal dari provisioning |
| Master cabang / toko / fasilitas Portal | Ditunda | Kode cabang & toko ada, terkunci `SPARTA_BRANCH_MASTER_ENABLED=false`; migration `021` belum dijalankan. Fasilitas menunggu model `Facility` di Portal |
| Ekosistem dummy `/pengujian` | Kode **sudah ikut di `main`** | Database `siaga_dummy` sudah ada. **Service Worker v3 sudah live di Production actual** (prasyarat rollout dummy terpenuhi). Container dummy, Traefik `/pengujian`, dan jaringan privat PostgreSQL **belum** disiapkan |
| Worker gempa dummy | Belum dikerjakan | Sebelumnya prioritas utama; ditunda demi integrasi Portal |
| Perbaikan PDF, foto Before/During/After, Google Drive, Spreadsheet koordinat | Belum / paralel | Sesuai master context §15, §18–§22 |
| Monitoring non-gempa | Ditunda | Master context §14 |

Bagian master context yang **sudah tidak berlaku**:
- §13 dan §26.4: "Integrasi identitas Portal SPARTA — PAUSED". Tahap user sekarang LIVE. Master cabang/toko/fasilitas tetap ditunda.
- §23: checkpoint GitHub. Posisi terbaru ada di bagian 3 di bawah.
- §16.11 dan §26.3: "Deployment Service Worker V3 belum terverifikasi". SW v3 sudah ter-deploy bersama `main`; verifikasi browser nyata belum dilakukan.

## 3. Posisi repository

| Repo | Branch | Commit | Keterangan |
|---|---|---|---|
| `Sparta_Siaga` | `main` (Production) | `3e39456` | Merge PR #13. Semua kode `dev` sampai perbaikan admin SSO |
| `Sparta_Siaga` | `dev` | `8c3032c` | `main` + satu commit dokumentasi |
| `login-sparta` | `master` (Production) | `9d303d1` | Merge PR #2 (paket SIAGA) |
| `login-sparta` | `dev-noval` | `d546f11` | Branch kerja pemegang modul SIAGA di Portal; sudah di-merge |

PR hari ini: SIAGA #11 (rilis besar), #12 (perbaikan audit CI), #13 (perbaikan login admin); Portal #2 (katalog role SIAGA).

## 4. Yang dikerjakan hari ini

**Kode SIAGA (`dev`, kini di `main`):**
- Provisioning memindahkan cabang user lama saat Portal menetapkan cabang lain (pemetaan nama/alias lewat `/v1/master/branches`); cabang gabungan yang setara tidak dianggap pindah.
- Transisi role: role Portal `USER` untuk akun lama mempertahankan role SIAGA; akun baru wajib role katalog.
- Runner migration: flag `--include-user-stage` (hanya membuka `018` + `020`) dengan cek duplikat ID Portal sebelum `020`.
- SSO gagal jelas bila `SPARTA_API_URL` kosong di Production (tidak lagi diam-diam ke `localhost`).
- Akun System Administrator darurat boleh masuk lewat SSO tanpa ditautkan/diubah.
- `.gitattributes`: semua migration dipaksa LF; audit packaging CI menerima pruning `public/uploads` penuh.

**Kode Portal (`dev-noval`, kini di `master`):** migration katalog 8 role SIAGA, seed, mock UI, URL di `set-provisioning-url.ts`, `prisma/ops/provisioning-siaga.sql`, bagian "Role SIAGA" di `module-sso-contract.md`, `sparta-siaga-sso-checklist.md`.

**Operasional Production (dijalankan pengguna):**
- Backup database `siaga`, lalu migration `018` + `020` dari terminal container SIAGA.
- Migration katalog role SIAGA dari terminal container Portal (`prisma migrate deploy`), lalu isi `provisioningUrl` SIAGA.
- Env: `SPARTA_PROVISIONING_SECRET` (SIAGA) = `SPARTA_PROVISIONING_SECRET_SIAGA` (Portal), `SPARTA_INTERNAL_API_KEY` di SIAGA.
- Data: `users.external_user_id` akun System Administrator darurat diganti dari penanda lama `adm0001` ke ID Portal akun admin SIAGA (sebelumnya memicu "Konflik identitas").

## 5. Keputusan pengguna (2 Desember 2026)

1. Tujuan integrasi: data user terpusat di Portal; perubahan langsung diterapkan di modul. Integrasi toko nanti.
2. Role SIAGA dikelola di Portal. Pindah cabang di Portal ikut diterapkan di SIAGA.
3. Role `USER` lama di Portal: SIAGA mempertahankan role lokal akun lama selama transisi.
4. Tidak ada "admin Portal": setiap pemegang modul (termasuk pengguna untuk SIAGA) mengelola sisi Portal modulnya.
5. Rilis langsung ke Production diizinkan; PR dibuat lewat browser GitHub (pengguna tidak memakai `gh auth login`).
6. Branch: SIAGA tetap `dev`/`main`; Portal memakai `dev-noval`.
7. AI langsung mengerjakan semua yang bisa dikerjakan sendiri; yang butuh akses database/Dokploy/GitHub UI diserahkan ke pengguna.

## 6. Cara kerja operasional

**Kelola user SIAGA:** Portal → `https://sparta-alfamart.web.id/#/manajemen-user` → **⋯ → Akses modul dan riwayat** → pilih role SIAGA → **Ganti role** / **Beri akses** / **Cabut**. Tab **Riwayat pengiriman** harus "Terkirim". Di SIAGA hanya **Hak Akses Role** dan **Akses Khusus User** yang diatur.

**Deploy SIAGA:** merge PR ke `main` → GitHub Actions (validasi → build image → webhook Dokploy) deploy otomatis. Validasi CI menjalankan `pnpm typecheck`, `scripts/test-web-worker-separation.ts`, `scripts/test-production-packaging-clean.ts`, `migrate-production.mjs --validate-only`; jalankan lokal sebelum merge.

**Deploy Portal:** merge ke `master` → GitHub Actions build image → webhook Dokploy (aplikasi **Login-backend**). **Migration Portal tidak otomatis**: jalankan di terminal container `cd /app/apps/api && pnpm exec prisma migrate status`, lalu `pnpm exec prisma migrate deploy` bila yang tertunda sudah dicek. Env `NIXPACKS_*` di Portal adalah sisa konfigurasi lama dan tidak dipakai.

**Migration SIAGA:** dari terminal container SIAGA (Dokploy), folder `/app`: `node scripts/migrate-production.mjs --status`, lalu `--preflight-only`, lalu terapkan. `021` tetap terkunci.

## 7. Pekerjaan berikutnya

**Integrasi Portal (pemeliharaan, tidak mendesak):**
- Rapikan bertahap 563 akses SIAGA ber-role `USER` di Portal.
- Rapikan 12 user yang cabangnya berbeda antara Portal dan SIAGA ([SIAGA_PORTAL_DATA_COORDINATION.md](./SIAGA_PORTAL_DATA_COORDINATION.md) §3).
- Rotasi kredensial Portal yang sempat tertempel di percakapan (password database Portal, `SESSION_SECRET`, Google client secret & refresh token, master password, secret provisioning modul lain dan `SPARTA_INTERNAL_API_KEY` bersama pemilik modul).
- Hapus file lokal `scratch/sparta-provisioning-secret-siaga.credentials.local` bila nilainya sudah tersimpan aman.
- Opsional: label "Grant: Belum Diverifikasi" di Manajemen Pengguna selalu tampil (Portal tidak punya endpoint baca grant); bisa diganti menjadi status berbasis `last_provisioned_at`.
- Beri tahu pemilik Energy: `CORS_ORIGINS` Portal kemungkinan salah ketik (`…energy…//siaga…` tanpa koma).

Status DONE/BELUM seluruh to-do list dan urutan rekomendasi: [SIAGA_TODO_STATUS_2026-12-02.md](./SIAGA_TODO_STATUS_2026-12-02.md). Pengguna menahan urutan itu untuk memperbaiki UI dan fitur web terlebih dahulu.

**Kandidat prioritas berikutnya (tentukan bersama pengguna):**
1. Worker gempa dummy (master context §17), lalu provisioning container dummy `/pengujian` (DUMMY_ECOSYSTEM_SETUP.md §8): container, volume, Traefik tanpa StripPrefix, `pg_hba` subnet internal, uji browser.
2. Perbaikan preview/download PDF (master context §18).
3. Google Drive & Master Foto Existing (dikerjakan paralel di room lain; jangan diambil alih).

## 8. Hal yang perlu diwaspadai

- Merge ke `main` SIAGA langsung deploy ke Production. Pasang env di Dokploy sebelum merge.
- Merge PR saat commit perbaikan belum di-push membuat CI gagal (terjadi pada PR #11). Pastikan PR berisi commit terakhir.
- Akun System Administrator darurat kini tertaut ke ID Portal admin SIAGA. Bila akun Portal itu dihapus/diganti, login admin SIAGA lewat SSO ikut terdampak.
- Event provisioning pertama untuk akun SSO lama mencabut sesinya sekali (user perlu masuk ulang lewat Portal).
- Replay massal semua user tidak dijalankan dan tidak wajib. Jangan menjalankan `scripts/sparta-siaga-bootstrap.ts --apply` (menulis langsung ke database Portal).
- Jangan mengirim isi env/secret ke chat; cukup nama variabelnya.

## 9. Guardrail yang tetap berlaku

AI tidak mengakses database perusahaan secara langsung dan tidak membaca file kredensial; perubahan database dijalankan pengguna dengan query yang disiapkan dan dicek dulu. Tidak menjalankan worker Production dari lokal, tidak menyalin data actual ke dummy, tidak membuat branch SIAGA baru, dan tidak memakai `git add .` (ada dokumen paralel milik pengguna, mis. `docs/01-prd-and-specs/EARTHQUAKE_*.md`). Daftar lengkap: master context §5.

## 10. File penting yang berubah hari ini

| File | Isi |
|---|---|
| `lib/sparta-provisioning.ts` | Receiver: pindah cabang, transisi role `USER` |
| `lib/sso-service.ts` | Pencocokan SSO, akun admin darurat, `SPARTA_API_URL` wajib di Production |
| `scripts/migrate-production.mjs` | Flag `--include-user-stage`, cek duplikat ID Portal |
| `scripts/sparta-siaga-bootstrap.ts` | Preview memisahkan role `USER` lama |
| `scripts/test-production-packaging-clean.ts` | Audit packaging menerima pruning `public/uploads` |
| `.gitattributes` | LF untuk semua migration |
| `docs/05-production/SIAGA_PORTAL_INTEGRATION_MASTER_CONTEXT.md` | Konteks integrasi Portal |
| `login-sparta`: `apps/api/prisma/migrations/20261202100000_siaga_module_roles`, `docs/integration/sparta-siaga-sso-checklist.md` | Paket SIAGA di Portal |
