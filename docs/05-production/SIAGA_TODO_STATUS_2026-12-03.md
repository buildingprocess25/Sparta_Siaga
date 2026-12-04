# SPARTA SIAGA — Status To Do List per 3 Desember 2026

Dokumen ini menggantikan [SIAGA_TODO_STATUS_2026-12-02.md](./SIAGA_TODO_STATUS_2026-12-02.md). Isinya gabungan to-do list asli pengguna dengan task yang ditemukan pada 3 Desember 2026, dikelompokkan menurut apa yang harus selesai sebelum SIAGA dipakai semua user.

Kode asal di akhir item:
- **TD**: To do list
- **UR**: URGENT
- **INT**: To Do List — Integrasi SPARTA SIAGA
- **DM**: To Do List — Improvement Disaster Monitoring
- **PF**: To Do List — Penyempurnaan Fitur dan Persiapan Pengujian
- **Baru**: ditemukan 3 Desember 2026

Ringkasan: 11 selesai, 8 wajib, 5 menyusul, 2 kelompok ditunda.

## Kapan SIAGA dianggap siap pakai

SIAGA siap dipakai semua user bila kelima syarat ini terpenuhi:

1. Setiap peran (BMS, BES, BBS, BMC, BEC, BBC, BM, BnM, GM/SM HO, Admin HO, System Admin) sudah menjalankan alurnya sampai selesai di lingkungan uji tanpa error.
2. Setiap peran hanya bisa melihat dan melakukan yang menjadi haknya. Bukti: audit route API dan uji silang, misalnya user cabang A mencoba membuka laporan cabang B.
3. Laporan sampai ke PDF final dan tersimpan di Drive, dan notifikasi sampai ke orang yang tepat.
4. Peran dan cabang semua user di Portal sudah benar.
5. Tidak ada data uji di Production, dan kredensial yang pernah tertempel di percakapan sudah dirotasi.

Temuan UAT yang menghalangi alur masuk ke bagian B. Temuan kosmetik masuk ke bagian C.

## A. Sudah selesai

1. Parameter gempa dari analisis BMKG setahun terakhir. (TD 1)
2. Hak akses dan izin akun Admin HO. (TD 4, TD 6)
3. Konfigurasi dan keamanan environment Development dan Production. (INT 1)
4. Integrasi identitas, user, role, dan hak akses dengan Portal SPARTA, live sejak 2 Desember 2026. (INT 2)
5. Penyesuaian database, tampilan, dan fungsi terhadap master data internal SIAGA. (INT 6)
6. Evaluasi awal sumber data, biaya, dan lisensi API kebencanaan. (DM 1)
7. PDF bisa dilihat dan diunduh dengan format Engineering; PDF monitoring sudah dicek terbuka di Production pada 3 Desember 2026. (UR 3, PF 2)
8. Penyimpanan Google Drive aktif di Production, PDF final diarsipkan otomatis saat laporan ditutup, struktur folder `DOKUMEN SPARTA/<CABANG>/SIAGA/<No. Laporan> - <Lokasi>/`. (UR 4, PF 3)
9. Perbaikan akses dan alur 3 Desember 2026: celah `expiration`, `distributions`, dan instruksi ditutup; instruksi manajemen khusus GM HO dan SM HO; file Drive yang ukurannya tidak cocok dibuang ke trash; fallback alur approval memakai `locationKind`. (Baru)
10. Alur penyelesaian PIC → koordinator → BM final approval → BM Case Close terbukti benar: `scripts/test-completion-approval-task5.ts` 27/27 dan `scripts/test-milestone-handling-suite.ts` 16/16. Diperbaiki sekaligus: laporan `closed` tampil "Dalam Proses" di Tracking, label mentah di antrean bersama, dan status toko di peta tertahan pada laporan lama yang sudah `closed`; file yang terunggah ke Drive tanpa tercatat di `stored_files` kini dibuang ke trash dan salinan lokal dipertahankan. (Baru)
11. Audit hak akses 85 route API. Route laporan (daftar, riwayat, ekspor, detail, dan semua aksi) sudah membatasi cabang lewat `canAccessReport`, `getReportAccessSql`, dan `checkUserPermission`; pencarian toko/DC dibatasi cabang kecuali admin dan HO; route admin khusus System Admin; simulasi dan quick login tertutup di Production. Celah yang ditutup: proxy hanya memeriksa format cookie refresh, sehingga `/api/stores` (master toko nasional), `/api/disasters/earthquakes`, `/api/disasters/floods`, `/api/weather`, `/api/weather/radar`, dan daftar skenario `/api/simulation/status` bisa dibuka tanpa login dengan cookie palsu. Keenamnya kini memeriksa sesi sendiri; test `tests/public-data-routes-auth.test.ts`. Peta toko dan DC tetap menampilkan seluruh lokasi nasional ke semua user yang login, sesuai desain. (Baru, TD 7)

## B. Wajib sebelum dipakai semua user

| # | Task | Pelaksana | Asal |
|---|---|---|---|
| 3 | Rapikan peran dan cabang user di Portal: 563 akses ber-role `USER`, 12 user dengan cabang berbeda, 24 user HO ber-role `admin` (cek apakah ada GM/SM sungguhan) | Pengguna | Baru |
| 4 | Lingkungan uji: satu aplikasi Production dengan login trial yang memakai database `siaga_dummy` terpisah (menggantikan rencana container `/pengujian`) | Claude + pengguna | PF 1 |
| 5 | UAT alur lengkap per peran: laporan gempa otomatis dan manual → pemeriksaan BMS/BES/BBS → persetujuan BM → estimasi → kesiapan → progres → completion → koordinator → BM tutup → PDF final → Drive | Pengguna (penguji) + Claude (perbaikan) | TD 3, INT 7, PF 7 |
| 6 | Notifikasi: batas parameter sudah ada di server (M ≥ 4, tabel V1 + MMI, BMKG/USGS, ≤ 60 menit, push ke cabang terdampak + HO). 4 Desember 2026: popup dan bunyi di aplikasi kini hanya untuk cabang terdampak, HO, dan System Admin; env `EMAIL_REDIRECT_ALL_TO` mengalihkan semua email ke satu alamat uji; email persetujuan HO memakai format SPARTA Maintenance dan membedakan laporan otomatis gempa (data gempa) dengan laporan manual (pelapor, jenis kejadian). Email bisa dikirim lewat Gmail OAuth seperti SPARTA Maintenance (env `GMAIL_USER` + token Google yang sudah ada; `EMAIL_REDIRECT_TO` juga diterima). Sisa: uji email dengan alamat pengguna sendiri (bila token SIAGA belum punya izin Gmail, buat ulang dengan izin `https://mail.google.com/`), cek push saat UAT. WA ditunda menunggu keputusan mentor (privasi) | Claude + pengguna | TD 8, Baru |
| 7 | Foto existing toko: kode selesai 3 Desember 2026 (lihat catatan). Sisa: pasang env `STORE_PHOTOS_ROOT_FOLDER_ID`, jalankan migration `023`, pastikan akun Google SIAGA bisa membaca STORE PHOTOS, jalankan `scripts/index-store-photos.ts` (ulangi saat 2 regional sisanya selesai di-backup). Keterangan per foto saat upload pemeriksaan BMS/BES sudah ada (opsional, maks. 120 karakter), tampil di tinjauan BM dan PDF | Pengguna + Claude | UR 2, PF 4, TD 6 |
| 8 | Drive tuntas: uji upload foto di laporan asli (`stored_files` masih kosong), foto tampil kembali dari Drive di detail laporan, nama cabang SIAGA dicocokkan dengan folder Drive (butuh daftar folder cabang di `DOKUMEN SPARTA`) | Claude + pengguna | UR 4, PF 5, Baru |
| 9 | Tampilan: sesuai template SPARTA Maintenance, dashboard, HP dan tablet. Titik cabang dan klik cabang selesai 3 Desember 2026 (lihat catatan) | Claude | TD 2, TD 9, TD 11, TD 12 |
| 10 | Keamanan dan kebersihan: deploy PR terbaru, rotasi refresh token Google dan kredensial Portal yang pernah tertempel, hapus file kredensial di `scratch/`, hapus laporan uji `inc_test_closure_1793242156503`, hapus folder uji di Drive yang terunggah 3 Desember 2026 oleh script uji lokal (`INC-SPRINT-*` di cabang BANDUNG dan `INC-T5-*` di cabang G001) | Pengguna | Baru |

Nomor tabel tetap seperti semula; nomor 1 dan 2 sudah pindah ke bagian A. Urutan yang disarankan: 3 dan 10 paralel oleh pengguna, lalu 4 sebelum 5. Nomor 6–9 berjalan sambil UAT.

## C. Menyusul setelah dipakai

1. Excel data mentah gempa BMKG. Ditandai URGENT oleh pengguna, tetapi tidak memengaruhi keamanan pemakaian. (UR 1)
2. Koordinat toko dari Google Spreadsheet terbaru; kode ada di `lib/google-sheets-sync.ts`. (TD 5, PF 6)
3. Layer tiket AHO di peta; kode ada, belum diuji. (TD 10)
4. Temuan audit UI antislop (`anti-slop/audit-001-2026-12-02.md`, `anti-slop/audit-002-2026-12-02-peta.md`), termasuk Audit-001 No.13–14 pendekatan B.
5. Script uji lama yang usang, mis. Test J di `scripts/test-role-catalog-refinement.ts` (masih mengharapkan BM punya izin konfirmasi).

## D. Ditunda

1. Integrasi master data cabang, toko, dan fasilitas dari Portal / CarbonTrack; migration `021` masih terkunci. (INT 3–5)
2. Monitoring bencana non-gempa: audit API cuaca dan banjir, peringatan dini BMKG, kategorisasi dan penyaringan notifikasi, toko dan fasilitas terdampak, Alert Center, integrasi ke pelaporan, pengujian. (DM 2–8)

## Catatan

- Foto existing toko (3 Desember 2026): dokumentasi umum kondisi normal toko dari Drive `STORE PHOTOS/<Regional>/<CABANG>/<KODE>_<NAMA TOKO>/<n>_<Keterangan>.jpg`, bukan pasangan before/after kerusakan. Tabel `store_existing_photos` (migration `023`) diisi `scripts/index-store-photos.ts` (dry run dulu, lalu `--apply`, bisa `--regional="Regional 4"`); Drive hanya dibaca. Tampil di tab Dokumentasi detail laporan dan di semua PDF (Laporan Awal, Monitoring, Final, bundel) sebagai bagian "Foto Existing Toko (KODE)" dengan keterangan dari nama file. Laporan DC/fasilitas tidak memuat bagian ini; toko tanpa foto (termasuk 2 regional yang belum di-backup) ditulis "Coming soon". Foto diperkecil dan di-cache di `<storage>/.existing-photo-cache`.

- Script uji lokal kini mengosongkan `GOOGLE_DRIVE_ROOT_FOLDER_ID` agar tidak mengunggah ke Drive sungguhan. Script uji lain yang memanggil fungsi upload perlu perlakuan yang sama bila dijalankan dengan `.env.local`.
- Seed dummy di disk (`database/dummy/bundles/siaga_dummy_seed.sql`) tertinggal satu izin setelah instruksi dikhususkan untuk GM/SM HO. Jalankan `pnpm dummy:bundle:seed` lagi saat lingkungan uji dikerjakan.
- Sebaran user HO di Production per 3 Desember 2026: `admin` 24, `ho_admin` 7, `gm_ho` 1, `sm_ho` 2. Belum ada yang pernah membuat instruksi.
- Titik cabang di peta (3 Desember 2026): titik tidak lagi rata-rata koordinat, tetapi toko asli terdekat median. Cabang yang tokonya berjauhan lebih dari ±2,5° dipecah per wilayah dengan jumlah toko dan zoom sendiri ("SIDOARJO · wilayah 2/4"). Di master toko ini hanya SIDOARJO (Jatim 582, NTT 215, Kaltim 137, Papua Barat 66) dan CIKOKOL (8 toko di Kijang, Bintan). Perlu dicek apakah toko luar Jawa itu memang dipegang cabang SIDOARJO. "Fokus ke Cabang Ini" kini juga memasang filter cabang; penanda "Cabang X ×" di atas peta menghapusnya.
