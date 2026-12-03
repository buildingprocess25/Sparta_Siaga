# Audit Alur Bisnis SPARTA SIAGA (2 Desember 2026)

Cara audit: membaca kode `dev` dan membandingkannya dengan [SPARTA_SIAGA_MASTER_CONTEXT.md](./SPARTA_SIAGA_MASTER_CONTEXT.md) §7–§9 serta `docs/01-prd-and-specs/EARTHQUAKE_BUSINESS_RULES.md`. Audit ini membaca kode, **tidak menjalankan** alur end-to-end. 33 test integrasi butuh `SPARTA_ISOLATED_TEST_DATABASE_URL` dan belum dijalankan (lihat bagian 4).

Status: hasil audit saja. Belum ada perbaikan.

## 1. Ringkasan per alur

| Alur | Hasil | Catatan |
|---|---|---|
| Tabel V1 (magnitudo, kedalaman, radius) | ✅ Sesuai | `lib/earthquake-v1-parameters.ts` cocok dengan tabel §9.3; kombinasi di luar tabel tidak diberi radius |
| Gempa < M4,0 hanya dicatat dan ditampilkan | ✅ Sesuai | Disaring di worker (`server-daemon.ts:664`) dan di evaluasi (`earthquake-v1-mmi-service.ts:246`) |
| MMI resmi ≥ 6,0 tanpa pembulatan, null bukan nol | ✅ Sesuai | `earthquake-v1-mmi-service.ts:402-431`; BMKG diprioritaskan, USGS cadangan |
| Decision window 10 menit, Rule A/B/C | ✅ Sesuai | Waktu mulai disimpan di DB, tahan restart; keputusan dibekukan (`DECIDED`) sebelum dikirim |
| MMI terlambat tidak membuat tiket duplikat | ✅ Sesuai | Status `FINALIZED` + ID laporan dan tiket deterministik |
| Notifikasi per cabang + laporan per toko, satu paket | ✅ Sesuai, dengan 1 celah | Satu transaksi + advisory lock. Celah: temuan **B-1** |
| Kejadian sintetis/uji tidak memicu laporan actual | ✅ Sesuai | Guard sumber resmi dan pola nama (`server-daemon.ts:630-643`), catatan **B-5** |
| Freshness 60 menit, backfill 24 jam, pending tetap diproses | ✅ Sesuai | `server-daemon.ts:217-223, 648-657` |
| Notifikasi benar-benar sampai ke petugas | ❌ Belum | Temuan **B-2** |
| Laporan manual: role pembuat per jenis lokasi | ✅ Sesuai | BMS toko, BES DC, BBS gedung, BM semua; HO dan Admin ditolak |
| Laporan manual: lokasi sesuai cabang pengguna | ⚠️ Sebagian | Temuan **B-3** |
| Status awal laporan tidak bisa dilompati | ✅ Sesuai | Status awal dan progres 0 divalidasi server |
| Batas 24 jam (pengingat) dan 48 jam (`expired_unhandled`) | ✅ Sesuai | `report-lifecycle-service.ts`, dijalankan worker |
| Konfirmasi BnM: aman → riwayat, terdampak → penanganan | ✅ Sesuai | Route `confirm`/`approval` memeriksa status dan `canApproveAsBm` |
| Estimasi → kesiapan/SPK → progres → serah terima → final approval → case close | ✅ Sesuai | `workflow-actions.ts` (UI) dan pemeriksaan di server |
| Case close hanya BnM cabang sendiri setelah final approval | ✅ Sesuai | Dua route close berujung ke `CompletionApprovalService.closeCase` |
| Visibilitas HO (gempa otomatis langsung, manual setelah konfirmasi BnM) | ✅ Sesuai | `report-permissions.ts:53-71`, sama dengan dokumen |
| Pencarian toko/laporan dibatasi cabang | ✅ Sesuai di kode | `api/stores/search`, `api/incidents` GET memakai `canAccessReport` |
| DC/fasilitas dalam penilaian gempa | ➖ Di luar lingkup | Keputusan gempa hanya untuk toko (`EARTHQUAKE_BUSINESS_RULES.md:20`). Jalur fasilitas hanya ada di skrip UAT |

## 2. Temuan

**B-1. HIGH: Satu toko "ambiguous" menggagalkan seluruh paket gempa untuk semua cabang.**
- Lokasi: `lib/earthquake-v1-mmi-service.ts:679` dan `lib/earthquake-report-service.ts:84-102`.
- Penyebab: kalau satu toko punya lebih dari satu laporan gempa manual dalam rentang waktu kejadian, `ensureEarthquakeReport` mengembalikan `ambiguous`, lalu workflow melempar error di dalam transaksi.
- Akibat:
  - Seluruh transaksi di-rollback: laporan toko lain, notifikasi semua cabang, dan status `FINALIZED`.
  - Catatan `earthquake_reconciliation_cases` yang baru dimasukkan ikut ter-rollback, jadi kasusnya juga tidak muncul di halaman rekonsiliasi admin.
  - Worker mengulang setiap siklus dengan hasil yang sama. Akibatnya kejadian itu tidak pernah selesai, dan tidak ada cabang yang menerima tugas.
- Kemungkinan terjadi: cukup nyata. Saat gempa, BMS dan BM bisa sama-sama membuat laporan manual untuk toko yang sama.
- Arah perbaikan: lewati toko yang ambiguous (catat sebagai kasus rekonsiliasi di luar transaksi utama), lalu lanjutkan toko dan cabang lain.
- **Status 2 Des 2026: diperbaiki, belum di-commit.**
  - Toko ambiguous tidak lagi melempar error. Toko itu dicatat di `reconciliationRequiredStores` dan kasus rekonsiliasinya ikut tersimpan.
  - Toko itu tetap tercantum di notifikasi cabang, tetapi tidak dibuatkan laporan otomatis karena sudah ada laporan manual.
  - Test: `tests/earthquake-v1-mmi-reliability.test.ts`, "a store with several manual reports does not block the event…".

**B-2. HIGH: Notifikasi gempa tidak dikirim sebagai push ke perangkat.**
- Lokasi: `lib/earthquake-v1-mmi-service.ts:689-701`.
- Workflow Production hanya menulis `notification_logs` dengan channel `pwa_only`.
- `dispatchEarthquakePushNotifications` (`lib/web-push-service.ts:344`) hanya dipanggil dari `dispatchStageOneNationalNotification`, dan fungsi itu hanya dipakai oleh `scripts/run-earthquake-staging-uat.ts`.
- Akibat: petugas baru tahu ada tugas jika aplikasi sedang terbuka. Layout mengambil `/api/notifications/logs` secara berkala, tapi hanya selama halaman terbuka. HP yang aplikasinya tertutup tidak menerima apa pun. Padahal infrastruktur push (subscribe, service worker v3) sudah ada.
- Ini kemungkinan besar penyebab utama "notifikasi belum berjalan sesuai" pada to-do No. 3.
- **Status 2 Des 2026: diperbaiki, belum di-commit.**
  - Setelah paket laporan dan notifikasi tersimpan, proses yang memfinalisasi kejadian mengirim push satu kali per cabang lewat `dispatchEarthquakePushNotifications`.
  - Penerimanya mengikuti fungsi yang sudah ada: pelanggan push di cabang itu ditambah pelanggan HO nasional. Satu perangkat hanya menerima satu push per kejadian.
  - Kegagalan push hanya dicatat dan tidak membatalkan laporan.
  - Push tidak dikirim di mode dummy, testing, dev read-only, atau saat workflow memakai pool suntikan.
  - Batasan: kalau proses mati tepat setelah commit dan sebelum push terkirim, push untuk kejadian itu tidak diulang. Notifikasi di aplikasi tetap ada.
  - Test: 5 test push baru di `tests/earthquake-v1-mmi-reliability.test.ts`.

**B-3. MEDIUM: Server tidak mencocokkan toko laporan manual dengan master toko.**
- Lokasi: `app/api/incidents/route.ts` (POST).
- Cabang yang dicocokkan dengan cabang pengguna adalah `body.branch` kiriman klien. Server tidak memeriksa bahwa `body.storeId` benar milik cabang itu.
- Jenis lokasi (toko, DC, gedung) juga ditebak dari awalan `storeId` (`FAC-`, `DC-`, `KANTOR-`).
- Akibat: klien yang salah atau sengaja dimanipulasi bisa membuat laporan untuk toko cabang lain dengan label cabang sendiri. Laporan itu lalu masuk antrean cabang yang salah. UI membatasi pilihan lokasi, tapi server belum.
- Arah perbaikan: ambil cabang dan jenis lokasi dari master toko/fasilitas berdasarkan `storeId`, lalu tolak bila tidak cocok.
- **Status 2 Des 2026: diperbaiki untuk toko dan DC, belum di-commit.**
  - `lib/report-location-guard.ts` mencari lokasi di tabel `stores` atau `facilities`.
  - POST laporan manual sekarang menolak:
    - lokasi yang tidak ada di master (422, `LOCATION_NOT_IN_MASTER`)
    - lokasi milik cabang lain (403, `LOCATION_BRANCH_MISMATCH`)
  - Cabang laporan diambil dari master, bukan dari klien.
  - Kode toko yang dikirim sebagai DC juga tertolak.
  - `stores.branch_code` hanya dibaca bila tahap master cabang aktif, karena kolom itu baru ada setelah migration `021`.
  - Laporan gedung/kantor belum punya master, sehingga masih memakai pemeriksaan cabang dari request.
  - Test: `tests/report-location-guard.test.ts`.

**B-4. MEDIUM: Dashboard menampilkan gempa di bawah M4,0 sebagai peringatan merah.**
- Detail sudah dicatat di `anti-slop/audit-001-2026-12-02.md` No. 1 dan 2.
- Secara bisnis, gempa < M4,0 seharusnya "monitoring saja", tetapi kartu dashboard tetap merah dengan "18 Toko dalam pantauan" yang bukan hasil kejadian itu.
- Ini bertentangan dengan to-do No. 8 dan No. 9.
- **Status 2 Des 2026: diperbaiki, belum di-commit.**
  - Warna kartu "Gempa terkini" kini mengikuti keputusan 6 November 2026 (`Laporan_Keputusan_Pemantauan_Gempa_SPARTA.pdf`). Merah: M4,0 ke atas dengan toko yang lolos V1 + MMI. Kuning: masih dalam masa tunggu 10 menit atau belum ada hasil penilaian. Hijau: di bawah M4,0 atau hasil penilaian kosong.
  - Pengguna cabang hanya melihat merah kalau ada toko di cabangnya yang lolos; HO dan Admin melihat hasil nasional.
  - Angka toko diambil dari hasil penilaian gempa itu sendiri lewat `GET /api/earthquakes/[id]/assessment` (hanya jumlah per cabang, tanpa detail toko). Teks "18 Toko dalam pantauan" dihapus.
  - Sekaligus: badge "Verifikasi" memakai token status (lolos kontras AA) dan tanggal laporan tampil dalam format WIB.
  - Test: `tests/earthquake-dashboard-status.test.tsx` (11 test).

**B-5. LOW: Guard kejadian sintetis bisa salah menolak gempa asli.**
- Lokasi: `lib/server-daemon.ts:632-636`.
- Kejadian dianggap uji jika judulnya mengandung `test|simul|uji|demo` di posisi mana pun.
- Nama wilayah asli yang memuat potongan kata itu akan dilewati tanpa laporan.
- Arah perbaikan: cocokkan kata utuh, atau hanya periksa ID/penanda simulasi, bukan judul BMKG.
- **Status 2 Des 2026: diperbaiki, belum di-commit.** Penyaring dipindah ke `lib/earthquake-source-guard.ts`. ID tetap dicek per potongan kata (ID resmi tidak memuatnya); judul hanya dianggap uji bila memuat kata utuh test/simulasi/simulation/uji/ujicoba/demo. Nama tempat seperti Pujiharjo atau Demota tidak lagi tertolak. Test: `tests/earthquake-source-and-depth-guards.test.ts`.

**B-6. LOW: Kedalaman tidak valid dianggap 10 km di `getV1Coverage`.**
- Lokasi: `lib/earthquake-v1-parameters.ts:57`.
- Workflow utama aman, karena menolak kedalaman tidak valid sebelum menilai (`earthquake-v1-mmi-service.ts:602`).
- Pemanggil lain (radius V1 di peta, popup) bisa menampilkan radius untuk kedalaman yang sebenarnya tidak diketahui.
- **Status 2 Des 2026: diperbaiki, belum di-commit.** Kedalaman tidak diketahui atau negatif kini tidak punya rentang V1 (kecuali M8,0 ke atas yang mencakup semua kelompok) dan kelompoknya tertulis "Kedalaman tidak diketahui". Angka 10 km karangan juga dihapus dari pemanggil: halaman alerts, daftar gempa, peta, `haversine.ts`, dan `earthquake-reconciliation.ts`. Test yang sama.

**B-7. INFO: Penerima notifikasi tercatat `recipientGroup: "BMS"`.**
- Baca notifikasi bencana bersifat nasional untuk semua pengguna yang punya `NOTIFICATION_VIEW` (`notification-access.ts`), jadi BMC dan BnM tetap bisa melihatnya.
- Ketika push (B-2) diaktifkan, perlu ditentukan siapa yang menerima push per cabang: BMS saja, atau juga BMC dan BnM.

**B-8. MEDIUM (perlu dicek): test SSO/admin user gagal saat database Aiven uji menyala.**
- Lokasi: `tests/user-management-sso-integration.test.ts`.
- 9 dari 12 test gagal. Contohnya System Administrator mendapat 403 di `/api/admin/users`, dan status grant menjadi `UNVERIFIED`, bukan `ACTIVE`.
- Saat database tidak terjangkau, test yang sama lulus.
- File yang diubah pada perbaikan B-1 sampai B-3 tidak dipakai oleh route ini. Jadi dugaannya test bergantung pada data user di database uji, atau ada perbedaan perilaku izin admin saat database tersedia.
- Perlu dicek terpisah sebelum test ini dipakai sebagai bukti.
- **Hasil penyelidikan 2 Des 2026: bukan bug aplikasi dan bukan regresi. Test sudah diperbaiki, belum di-commit.**
  - Koreksi: test ini sebelumnya juga gagal. Kegagalannya terjadi di tingkat suite karena `SPARTA_ISOLATED_TEST_DATABASE_URL` belum di-set, sehingga sub-test tidak pernah berjalan. Setelah URL di-set, sub-test berjalan dan gagal karena tiga sebab yang sudah lama ada di test.
  - Sebab 1: `createAuthHeaders` memanggil `signSession({ id })` tanpa `v`, sehingga token bernilai `SESSION_VERSION` 2. Versi token user di database 1, jadi `getSessionUser` menganggap token sudah dicabut. Semua jalur login sungguhan di `session-service.ts` mengirim `v` dari database. Perbaikan: test mengambil `tokenVersion` dari database.
  - Sebab 2: test runner tidak men-set `APP_ENV`/`SPARTA_ENVIRONMENT`, sehingga lingkungan aman jatuh ke `production`. Di lingkungan itu `canUseSessionIdentity` sengaja menolak akun pengembangan berdomain `@sparta-siaga.local`, yang dipakai oleh akun di database uji. Perbaikan: test men-set lingkungan `development`, seperti `tests/dev-readonly-environment.test.ts`.
  - Sebab 3: test 9–12 menguji endpoint baca grant Portal yang tidak pernah ada. Sejak 24 Nov 2026 `querySpartaBatchModuleGrants` sengaja selalu `UNVERIFIED`, sesuai `SIAGA_PORTAL_INTEGRATION_MASTER_CONTEXT.md:126`. Perbaikan: diganti satu test yang mengunci kontrak sekarang (selalu `UNVERIFIED`, tidak pernah `NO_GRANT`, dan Portal tidak dipanggil).
  - Hasil: 9/9 lulus. Penjaga sysadmin dan user SSO terbukti menolak demote, nonaktif, hapus, dan ganti password. Ketiga akun uji tidak berubah.
  - Perlu dicek di Production (oleh pengguna): apakah email System Administrator darurat berakhiran `@sparta-siaga.local`. Kalau ya, login password lokal akun itu ditolak di Production oleh `canUseSessionIdentity`, dan akun itu hanya bisa masuk lewat SSO. Ini sesuai catatan handover, tapi perlu dipastikan disengaja.
  - **Sudah dicek pengguna 2 Des 2026 (screenshot `/admin/users` Production):** email System Administrator darurat adalah `siaga@admin.com` (bukan `.local`), sumber LOKAL, status ACTIVE, "Terhubung SSO". Aturan `canUseSessionIdentity` tidak memblokirnya. Tidak ada tindakan lanjutan.

**B-9. MEDIUM: Sisa data uji di Production (permintaan pengguna 3 Des 2026: Production hanya memakai data asli BMKG/USGS).**
- Sudah aman sebelumnya: rute simulasi, Mode Pengujian, dan Quick Login ditolak server di Production; tab "Mode Pengujian" di Pengaturan hanya tampil bila server mengizinkan simulasi.
- **Diperbaiki 3 Des 2026, belum di-commit:**
  - Log distribusi WhatsApp tidak lagi mencatat nomor rekaan `+6280000000x`. Penerima tertulis "WhatsApp belum dikonfigurasi" dengan status `not_configured`.
  - Kode popup uji berisi data rekaan "Gempa M5,6 Cabang SIDOARJO" di Notification Center dihapus.
  - Test: `tests/production-no-fabricated-data.test.ts`.
- Ekosistem dummy `/pengujian` tetap dipertahankan: worker dummy memakai gempa asli BMKG/USGS, hanya toko, akun, dan database (`siaga_dummy`) yang terpisah, dan tidak mengirim push.

## 3. Yang sudah dibuktikan oleh test (dari kode test, bukan dijalankan ulang di audit ini)

- Matriks otorisasi negatif: cabang lain diblokir, Admin tidak bisa case close, HO tidak bisa membuat laporan manual (`task.md` E.7).
- Skenario daemon: jendela tunggu bertahan saat restart, batas waktu tanpa update feed, rollback saat gagal, worker bersamaan tidak menggandakan, MMI terlambat tidak menambah laporan (`tests/earthquake-daemon-*.test.ts`).

## 4. Belum terverifikasi

- Menjalankan alur end-to-end di database. 33 test integrasi membutuhkan `SPARTA_ISOLATED_TEST_DATABASE_URL`. Database Aiven uji sekarang sudah menyala (dev lokal berjalan), jadi test ini bisa dijalankan bila variabel tersebut diisi.
- Kewajiban foto sebelum submit laporan manual (to-do Penyempurnaan No. 4).
- PDF laporan (sudah tercatat PENDING).

## 5. Usulan urutan perbaikan

1. **B-1**: satu toko tidak boleh menghentikan seluruh kejadian. Risiko operasional paling besar saat gempa nyata.
2. **B-2**: kirim push untuk tugas gempa. Perlu keputusan penerima (B-7).
3. **B-3**: validasi lokasi laporan manual dari master.
4. **B-4**: bersama perbaikan dashboard (audit-001 No. 1–2).
5. **B-5, B-6**: perbaikan kecil.
