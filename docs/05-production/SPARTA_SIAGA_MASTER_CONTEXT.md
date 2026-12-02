# SPARTA SIAGA — MASTER PROJECT CONTEXT & AI HANDOVER

**Last Updated:** 1 Desember 2026  
**Project:** SPARTA SIAGA  
**Organization:** Alfamart  
**Repository:** https://github.com/buildingprocess25/Sparta_Siaga  
**Production URL:** https://siaga.sparta-alfamart.web.id  
**Active Development Branch:** dev  
**Production Branch:** main

> **Pembaruan 2 Desember 2026:** baca [SIAGA_HANDOVER_2026-12-02.md](./SIAGA_HANDOVER_2026-12-02.md) lebih dulu. Integrasi user dengan Portal SPARTA (SSO + provisioning) sudah LIVE, dan seluruh isi `dev` (termasuk kode ekosistem dummy dan Service Worker v3) sudah ada di `main`. Status di §13, §16.11, §23, dan §26 yang bertentangan mengikuti dokumen handover.

---

# 0. INSTRUKSI UNTUK AI YANG MENERIMA DOKUMEN INI

Dokumen ini merupakan master context project SPARTA SIAGA yang disusun berdasarkan riwayat pengembangan, diskusi kebutuhan bisnis, keputusan pengguna, audit source code, pengujian, dan progres terakhir.

Gunakan dokumen ini sebagai baseline untuk melanjutkan pekerjaan.

Ketentuan:

1. Pahami keseluruhan konteks sebelum memberikan rekomendasi atau melakukan perubahan.
2. Jangan menganggap project ini sebagai project baru.
3. Jangan mengulang pekerjaan yang sudah selesai.
4. Jangan mengubah keputusan bisnis atau arsitektur yang telah disepakati tanpa persetujuan pengguna.
5. Jika diperlukan, lakukan verifikasi source code terbaru berdasarkan repository dan branch aktif.
6. Bedakan status implementasi, pengujian, deployment, dan operasional live.
7. Jangan menandai pekerjaan DONE apabila belum terdapat bukti penyelesaian.
8. Fokus pada pekerjaan aktif dan jangan memperluas scope tanpa kebutuhan.
9. Jangan mencampurkan pekerjaan SPARTA SIAGA dengan SPARTA Engineering, Maintenance, Vendor Partnership, atau project lainnya.
10. Jangan meminta kredensial database perusahaan kepada pengguna.
11. Jangan mengakses atau melakukan mutasi database perusahaan secara langsung melalui AI.
12. Jangan melakukan migration live, commit, push, merge, atau deployment tanpa persetujuan.
13. Pertahankan seluruh fitur existing dan hindari regression.
14. Gunakan bahasa Indonesia yang mudah dipahami, tetapi pertahankan istilah teknis yang diperlukan.
15. Hindari audit berulang apabila hasil audit sebelumnya masih relevan dan tidak terdapat perubahan yang memengaruhi hasilnya.

Cara kerja yang digunakan:

- AI berperan dalam analisis, perencanaan, audit, penyusunan prompt, dan review hasil implementasi.
- Antigravity atau coding agent lokal digunakan untuk implementasi pada repository.
- Administrator melakukan konfigurasi database dan server perusahaan secara manual.
- GitHub digunakan untuk memverifikasi hasil implementasi yang telah di-push.
- Pekerjaan dapat dilakukan secara paralel, tetapi perubahan antar-scope tidak boleh saling menimpa.

---

# 1. PROJECT OVERVIEW

## 1.1 Definisi SPARTA SIAGA

SPARTA SIAGA merupakan sistem monitoring kebencanaan dan pengelolaan insiden yang digunakan untuk membantu perusahaan mengetahui potensi dampak bencana terhadap toko, distribution center, bangunan, serta fasilitas perusahaan.

SPARTA SIAGA bukan hanya aplikasi informasi gempa.

Sistem menghubungkan data kebencanaan dengan master data aset perusahaan, menentukan lokasi yang membutuhkan pemeriksaan, memberikan notifikasi kepada pihak terkait, membentuk laporan, mengelola verifikasi, approval, proses penanganan, dokumentasi, dan penyelesaian kejadian.

## 1.2 Tujuan utama

- Monitoring kejadian bencana secara terpusat.
- Mengidentifikasi toko dan fasilitas yang berpotensi terdampak.
- Mempercepat respons dan pemeriksaan lapangan.
- Menghindari kepanikan akibat notifikasi berlebihan.
- Menghasilkan laporan pemeriksaan otomatis berdasarkan parameter yang disepakati.
- Mendukung pelaporan insiden secara manual.
- Memantau proses penanganan hingga penyelesaian.
- Menyediakan dokumentasi foto sebelum, saat, dan setelah kejadian.
- Menyediakan laporan PDF dan histori kejadian.
- Memungkinkan Head Office melakukan monitoring lintas cabang.
- Mengintegrasikan sistem dengan ekosistem SPARTA.
- Menyediakan ekosistem pengujian yang tidak mengganggu operasional actual.

## 1.3 Pilar utama sistem

### Monitoring

Menerima informasi kebencanaan, menampilkan kejadian pada peta, dan mengidentifikasi potensi dampak.

### Response

Membentuk penugasan pemeriksaan, memberikan notifikasi, membuat laporan, serta melakukan verifikasi dan approval.

### Recovery

Melakukan estimasi, monitoring penanganan, dokumentasi, approval akhir, dan penutupan laporan.

---

# 2. HUBUNGAN DENGAN EKOSISTEM SPARTA

SPARTA SIAGA merupakan bagian dari ekosistem SPARTA.

| Sistem | Hubungan dengan SIAGA |
|---|---|
| Portal SPARTA / login-sparta | SSO, identitas pengguna, role, hak akses, master cabang dan toko |
| SPARTA Maintenance | Informasi dan tindak lanjut pekerjaan maintenance, termasuk tiket AHO |
| SPARTA Engineering | Informasi dan tindak lanjut pekerjaan teknis bangunan/fasilitas |
| CarbonTrack | Target sumber master fasilitas melalui Portal SPARTA |
| Google Drive | Penyimpanan dan pengambilan dokumentasi foto |
| Google Spreadsheet | Sumber koordinat toko terbaru |

Tidak seluruh integrasi tersebut sudah selesai atau aktif di Production.

SPARTA SIAGA tidak boleh menduplikasi fungsi sistem lain apabila fungsi tersebut sudah tersedia pada modul SPARTA terkait.

Database login-sparta hanya boleh digunakan melalui mekanisme baca atau integrasi resmi yang diizinkan perusahaan. Jangan melakukan mutasi langsung terhadap database Portal.

---

# 3. TEKNOLOGI DAN INFRASTRUKTUR

| Komponen | Teknologi |
|---|---|
| Frontend | Next.js, React, TypeScript |
| Backend | Next.js API Routes dan service layer |
| UI | shadcn/ui dan standardisasi visual SPARTA |
| Database | PostgreSQL |
| Development Database | Aiven |
| Production Hosting | Dokploy |
| Container | Docker |
| Reverse Proxy | Traefik |
| Version Control | GitHub |
| Package Manager | pnpm |
| Authentication | Portal SSO dan autentikasi khusus dummy |
| Session | JWT, access token, refresh token, cookie |
| Background Processing | Worker daemon |
| Notification | In-app, Web Push/PWA, email |
| Source Gempa | BMKG dan USGS |
| Storage | Private storage, dengan target integrasi Google Drive |

Repository:

https://github.com/buildingprocess25/Sparta_Siaga

Local workspace:

C:\buildingprocess25\sparta-siaga

Repository terkait sebagai referensi integrasi:

- sparta-engineering
- login-sparta
- SPARTA Maintenance

Jangan melakukan perubahan pada repository terkait tanpa scope dan persetujuan yang jelas.

---

# 4. ENVIRONMENT ARCHITECTURE

## 4.1 Development

Branch: dev

Database isolated:

sparta_siaga_isolated

Provider: Aiven.

Development digunakan untuk pengembangan, pengujian teknis, serta validasi fitur sebelum deployment.

Terdapat mode Development Read-Only yang dirancang agar pemeriksaan data actual dapat dilakukan tanpa izin mutasi.

Mode read-only wajib menggunakan role dan konfigurasi khusus. Jangan menggunakan kredensial write Production sebagai pengganti role read-only.

## 4.2 Production Actual

Branch: main

Hosting: Dokploy.

Database:

siaga

URL:

https://siaga.sparta-alfamart.web.id

Digunakan untuk operasional perusahaan.

## 4.3 Production Dummy

Database:

siaga_dummy

URL final yang telah disepakati:

https://siaga.sparta-alfamart.web.id/pengujian

Digunakan untuk pengujian oleh mentor dan stakeholder.

KEPUTUSAN ARSITEKTUR FINAL:

- Tidak membuat subdomain baru.
- Tidak membuat repository baru.
- Tetap menggunakan satu codebase.
- Actual dan dummy menggunakan container aplikasi terpisah.
- Actual dan dummy menggunakan database terpisah.
- Actual dan dummy memiliki login, cookie, JWT secret, session, storage, serta worker terpisah.
- Dummy tetap menggunakan hostname Production yang sama melalui subpath /pengujian.
- Desain tampilan pengujian mengikuti rancangan yang telah disetujui pengguna.
- Jangan menawarkan kembali opsi subdomain kecuali terdapat permintaan eksplisit dari pengguna.

## 4.4 Target arsitektur Production

Website Production:

siaga.sparta-alfamart.web.id

Reverse Proxy Traefik:

- Route / menuju container actual.
- Route /pengujian dan /pengujian/* menuju container dummy.

Container actual:

- Login existing melalui Portal SSO.
- Database siaga.
- Storage actual.
- Worker actual.

Container dummy:

- Login khusus dummy.
- Database siaga_dummy.
- Storage dummy.
- Worker dummy.

Kedua container menggunakan repository dan algoritma bisnis yang sama.

Arsitektur dummy sudah diimplementasikan secara teknis, tetapi deployment container dan routing live belum terverifikasi selesai.

---

# 5. SECURITY GUARDRAILS

Ketentuan keamanan bersifat wajib.

1. Jangan memberikan AI akses langsung ke database perusahaan.
2. Jangan meminta pengguna memberikan database URL, password, JWT secret, OAuth secret, atau refresh token.
3. Jangan menampilkan kredensial dalam log maupun hasil audit.
4. Jangan menyimpan kredensial dalam GitHub.
5. Jangan menjalankan worker Production actual dari lingkungan lokal.
6. Jangan menjalankan migration Production tanpa persetujuan.
7. Jangan menggunakan data actual untuk pengujian mutasi.
8. Jangan menyalin akun, password, session, atau transaksi actual ke database dummy.
9. Jangan memberikan akses database actual kepada runtime dummy.
10. Jangan mengirim notifikasi dummy kepada karyawan actual.
11. Jangan membuka port PostgreSQL ke internet untuk kebutuhan pengujian.
12. Jangan mengaktifkan integrasi eksternal dummy sebelum isolasi terverifikasi.
13. Jangan menonaktifkan security guard secara global hanya agar pengujian berhasil.
14. Jangan menggunakan testing_mode sebagai penentu pemilihan database dummy.
15. Jangan menggunakan git add . secara sembarangan ketika terdapat pekerjaan paralel.
16. Jangan membuat branch tambahan tanpa kebutuhan dan persetujuan.
17. Jangan push atau deploy tanpa persetujuan pengguna.

---

# 6. MODUL SPARTA SIAGA

Modul existing dan target pengembangan meliputi:

- Dashboard.
- Monitoring Map.
- Event Bencana.
- Monitoring Gempa.
- Monitoring Cuaca.
- Monitoring Banjir.
- Alert Center.
- Notification Center.
- Automatic Earthquake Reports.
- Manual Incident Reports.
- Store Verification.
- Facility Verification.
- Management Instructions.
- Approval BnM Manager.
- Estimation.
- Work Readiness.
- SPK Monitoring.
- Progress Monitoring.
- Milestone Progression.
- Completion Approval.
- Case Close.
- Historical Reports.
- HO Monitoring.
- PDF Preview dan Export.
- User Management.
- Role and Permission Management.
- Master Data Management.
- Layer Tiket AHO.
- Photo Evidence Management.
- Ekosistem Dummy.

Catatan: keberadaan modul dalam source code tidak otomatis berarti seluruh fungsi telah lolos UAT dan berjalan di Production.

---

# 7. BUSINESS FLOW

## 7.1 Laporan otomatis

Alur laporan otomatis gempa:

1. Worker mengambil informasi gempa resmi BMKG/USGS.
2. Kejadian gempa ditampilkan pada Monitoring Map dan Event Bencana.
3. Sistem memeriksa magnitudo, kedalaman, radius, dan official MMI.
4. Sistem menentukan toko yang memenuhi kriteria pemeriksaan.
5. Sistem membuat notifikasi penugasan per cabang.
6. Sistem membuat laporan pemeriksaan per lokasi yang memenuhi kriteria.
7. Notifikasi dan laporan terhubung dengan identitas kejadian gempa yang sama.
8. Petugas melakukan pemeriksaan kondisi lapangan.
9. Petugas melengkapi informasi dan dokumentasi.
10. BnM Manager melakukan konfirmasi sesuai kewenangan.
11. Jika aman, laporan masuk riwayat resmi tanpa proses perbaikan yang tidak diperlukan.
12. Jika terdampak, laporan masuk proses penanganan.
13. Proses penanganan dapat mencakup estimasi, kesiapan pekerjaan, SPK, progress, milestone, dan serah terima.
14. Dilakukan approval akhir.
15. Laporan ditutup sesuai kewenangan.
16. Dokumentasi dan histori dapat dipantau.

## 7.2 Laporan manual

Laporan manual digunakan untuk insiden yang dilaporkan langsung oleh pengguna, seperti:

- Kemalingan.
- Kebakaran.
- Banjir.
- Kerusakan toko.
- Kerusakan fasilitas.
- Kejadian lain sesuai kategori yang tersedia.

Alur umum:

1. Pengguna memilih lokasi sesuai hak akses.
2. Pengguna memilih kategori kejadian.
3. Pengguna mengisi informasi laporan.
4. Pengguna mengunggah bukti foto.
5. Laporan disubmit.
6. Dilakukan pemeriksaan/verifikasi.
7. Dilakukan konfirmasi BnM Manager.
8. Jika diperlukan, dilakukan estimasi dan penanganan.
9. Progress dan milestone dicatat.
10. Dilakukan approval penyelesaian.
11. Case close.
12. Laporan tersedia dalam histori dan PDF.

Detail alur harus mengikuti kategori, lokasi, role, dan status existing. Tidak seluruh laporan wajib melewati semua tahapan perbaikan.

## 7.3 Status laporan existing

Kelompok status yang terdapat dalam implementasi antara lain:

Preliminary dan verifikasi:

- pending_confirmation
- verifying
- pending_bm_approval
- clarification_requested
- rejected_invalid
- investigating
- expired_unhandled

Konfirmasi awal:

- confirmed_affected
- confirmed_safe

Penanganan:

- in_estimation
- awaiting_spk
- spk_issued
- in_maintenance
- in_construction
- awaiting_st

Penyelesaian:

- pending_final_approval
- approved_pending_close
- revision_requested
- resolved
- closed
- archived

Daftar tersebut bukan izin untuk membuat transition baru secara sembarangan. Periksa state machine dan permission existing sebelum mengubah flow.

---

# 8. ROLE DAN HAK AKSES

Role bisnis yang digunakan antara lain:

| Role | Fungsi umum |
|---|---|
| BMS | Pemeriksaan dan penanganan toko |
| BMC | Koordinasi fungsi Maintenance |
| BES | Pemeriksaan fasilitas/DC |
| BEC | Koordinasi fungsi Engineering |
| BBS | Pemeriksaan bangunan |
| BBC | Koordinasi fungsi Building |
| BnM Manager / bm | Konfirmasi, approval, dan case close sesuai kewenangan |
| GM HO | Monitoring dan instruksi manajemen sesuai permission |
| SM HO | Monitoring dan instruksi manajemen sesuai permission |
| Admin HO | Monitoring lintas cabang dan kemampuan manajemen tertentu |
| System Administrator | Administrasi dan akses khusus sistem |

Prinsip:

- Business role berbeda dari system role.
- Scope BRANCH berbeda dari scope HO.
- Pengguna cabang hanya boleh melihat data sesuai cakupan cabangnya.
- Pencarian toko dan laporan harus mengikuti scope cabang.
- Pengecualian akses lintas cabang harus berdasarkan permission yang sah.
- HO Admin tidak otomatis sama dengan System Administrator.

Temuan source code terakhir pada lib/report-permissions.ts:

- Laporan gempa otomatis terlihat oleh HO sejak dibuat untuk monitoring.
- Laporan manual baru terlihat oleh HO setelah konfirmasi resmi awal BnM Manager.
- Pengguna HO umumnya tidak melakukan tindakan operasional cabang.
- Kemampuan memberikan instruksi manajemen merupakan permission tersendiri.

Terdapat perbedaan antara komentar dokumentasi dan implementasi aktual mengenai visibilitas laporan gempa otomatis bagi HO. Hal tersebut perlu diselaraskan melalui dokumentasi dan pengujian, bukan mengubah business rule secara sepihak.

---

# 9. EARTHQUAKE MONITORING

## 9.1 Latar belakang parameter

Parameter gempa dikembangkan berdasarkan kebutuhan atasan untuk menentukan kombinasi magnitudo, kedalaman, radius, dan intensitas yang paling sesuai bagi SPARTA SIAGA.

Analisis histori gempa selama satu tahun telah dilakukan.

Tujuan parameter bukan menganggap semua gempa sebagai kejadian darurat, tetapi menentukan lokasi yang membutuhkan pemeriksaan.

## 9.2 Aturan utama

Semua kejadian resmi yang diterima dan valid dalam cakupan monitoring harus dicatat dan ditampilkan.

Gempa di bawah M4,0:

- Monitoring saja.
- Tidak membentuk laporan pemeriksaan otomatis.
- Tidak mengirim notifikasi penugasan otomatis.

Gempa M4,0 ke atas:

- Evaluasi menggunakan V1 dan official MMI.
- Jika memenuhi kriteria, notifikasi dan laporan pemeriksaan dibentuk sebagai satu paket kejadian.

## 9.3 Parameter V1

| Magnitudo | Kedalaman maksimum | Radius |
|---|---:|---:|
| M di bawah 4,0 | Tidak berlaku | Tidak ada |
| 4,0 sampai kurang dari 5,0 | 30 km | 20 km |
| 5,0 sampai kurang dari 6,0 | 30 km | 50 km |
| 6,0 sampai kurang dari 7,0 | 40 km | 160 km |
| 7,0 sampai kurang dari 8,0 | 50 km | 200 km |
| M 8,0 atau lebih | Semua kelompok kedalaman valid | 250 km |

Parameter tersebut telah diperiksa pada:

lib/earthquake-v1-parameters.ts

Single source of truth untuk tabel V1 harus tetap dipertahankan.

Kombinasi magnitudo dan kedalaman yang tidak tercakup tidak boleh diberi radius tambahan atau default secara sembarangan.

## 9.4 Official MMI

MMI merupakan intensitas guncangan pada lokasi tertentu, berbeda dari magnitudo yang menggambarkan besaran gempa.

Gunakan official ShakeMap dari BMKG atau USGS sesuai workflow existing.

Ketentuan:

- Official MMI ≥ 6,0 memenuhi kriteria inspeksi.
- Official MMI di bawah 6,0 tidak memenuhi kriteria inspeksi otomatis.
- Gunakan nilai MMI asli tanpa pembulatan untuk mengambil keputusan.
- MMI 5,8 tidak boleh dibulatkan menjadi 6.
- Toko di luar radius V1 dapat memenuhi kriteria apabila official MMI ≥ 6,0.
- MMI yang tidak tersedia harus dicatat sebagai unknown/null, bukan nol.

## 9.5 Decision Window

Batas waktu penilaian: 10 menit berdasarkan workflow existing.

Rule A:

Jika official MMI mencakup seluruh toko kandidat V1, lakukan penilaian tanpa menunggu batas waktu.

Rule B:

Jika MMI hanya mencakup sebagian kandidat, tunggu hingga cakupan lengkap atau batas waktu keputusan.

Ketika batas waktu tercapai:

- Toko yang memiliki official MMI menggunakan MMI.
- Toko yang tidak memiliki MMI menggunakan fallback V1.

Rule C:

Jika official MMI tidak tersedia sampai batas waktu, gunakan fallback V1.

MMI yang datang setelah keputusan final disimpan untuk monitoring tanpa membuat tiket duplikat.

## 9.6 Data integrity dan freshness

- Hanya kejadian resmi BMKG/USGS yang valid dapat memicu workflow actual.
- Kejadian synthetic/test tidak boleh memicu laporan actual.
- Default freshness untuk pembentukan alert baru adalah 60 menit.
- Default bounded backfill adalah 24 jam.
- Pending workflow harus tetap diproses sesuai ketentuan meskipun live feed mengalami gangguan.
- Gunakan canonical event ID.
- Hindari duplikasi kejadian dari beberapa provider.
- Hindari duplikasi laporan dan notifikasi.
- Workflow state harus tetap tersedia setelah restart.
- Jangan mengaktifkan replay otomatis pada worker live.

Parameter freshness tersebut merupakan default source code terakhir yang terverifikasi, bukan izin untuk mengubah konfigurasi Production.

## 9.7 Notifikasi gempa

Target:

- Satu notifikasi penugasan per cabang untuk kejadian yang sama.
- Notifikasi memuat daftar toko yang memenuhi kriteria.
- Laporan pemeriksaan dibuat per lokasi yang memenuhi kriteria.
- Seluruhnya terhubung dengan canonical event ID.
- Jika tidak ada toko yang memenuhi kriteria, kejadian hanya ditampilkan pada monitoring.

Sistem tidak boleh menyatakan toko mengalami kerusakan fisik hanya berdasarkan V1 atau MMI. Kerusakan actual membutuhkan verifikasi lapangan.

## 9.8 Source code terkait

- lib/disaster-service.ts
- lib/server-daemon.ts
- lib/earthquake-v1-parameters.ts
- lib/earthquake-v1-mmi-service.ts
- lib/earthquake-db.ts
- lib/official-earthquake-mmi.ts
- lib/earthquake-intensity-service.ts
- lib/earthquake-report-service.ts
- lib/notification-service.ts
- lib/store-master-loader.ts

Fungsi executeEarthquakeV1MmiWorkflow() merupakan workflow utama yang sudah tersedia dan mendukung penggunaan database pool sebagai parameter.

Jangan menduplikasi algoritma ini untuk worker dummy.

---

# 10. DASHBOARD DAN UI STANDARDIZATION

## 10.1 Standardisasi tampilan

Seluruh tampilan SPARTA SIAGA perlu diselaraskan dengan template SPARTA Maintenance.

Tujuan:

- Konsistensi tampilan seluruh ekosistem SPARTA.
- Konsistensi layout, komponen, navigasi, dan interaksi.
- Mempermudah pengguna yang menggunakan lebih dari satu modul.
- Mempertahankan identitas dan kebutuhan khusus SIAGA.

Jangan melakukan redesign seluruh aplikasi tanpa kebutuhan.

## 10.2 Indikator gempa Dashboard

Permasalahan awal:

Highlight merah pada informasi gempa terkini dapat membuat pengguna panik meskipun cabangnya tidak terdampak.

Konsep yang telah disepakati:

| Warna | Makna |
|---|---|
| Merah | Cabang memenuhi kriteria terdampak atau membutuhkan pemeriksaan |
| Kuning | Cabang berada pada jarak menengah atau membutuhkan pemantauan |
| Hijau | Cabang berada jauh dari wilayah gempa atau tidak terindikasi terdampak |

Indikator harus konsisten dengan penilaian gempa, penerbitan notifikasi, dan laporan.

Merah tidak otomatis berarti kerusakan telah dikonfirmasi.

Threshold numerik kategori kuning/hijau masih perlu diverifikasi dari keputusan bisnis dan implementasi existing.

## 10.3 Responsive design

Aplikasi harus dapat digunakan melalui:

- Laptop/desktop.
- Tablet.
- Handphone.

Pastikan sidebar, tabel, modal, form, dashboard, peta, upload foto, dan preview PDF tetap dapat digunakan.

## 10.4 Monitoring Map

Tugas terkait peta:

- Menampilkan toko.
- Menampilkan cabang.
- Menampilkan kejadian gempa.
- Menampilkan informasi cakupan dampak.
- Menampilkan layer tiket AHO.
- Memperbaiki titik cabang Sidoarjo.
- Ketika memilih cabang, hanya menampilkan titik yang sesuai dengan cabang tersebut.
- Menyesuaikan filter berdasarkan kode cabang setelah master Portal tersedia.
- Menggunakan koordinat terbaru dari Spreadsheet.

---

# 11. MASTER TO DO LIST AWAL

Status:

- DONE: telah selesai sesuai scope.
- DONE TECHNICAL: implementasi teknis tersedia, belum seluruhnya diuji live.
- FINAL VALIDATION: membutuhkan pengujian akhir.
- ON PROGRESS: sedang dikembangkan.
- PAUSED: sengaja ditunda.
- PENDING: belum selesai.
- UNVERIFIED: bukti belum cukup.

| No. | Task | Status terakhir |
|---|---|---|
| 1 | Analisis histori gempa satu tahun dan penentuan parameter | DONE |
| 2 | Penyesuaian seluruh tampilan dengan template SPARTA Maintenance | FINAL VALIDATION |
| 3 | Target Production 11 Oktober 2026, notifikasi, alur laporan, dan pengujian | FINAL VALIDATION |
| 4 | Hak akses Admin HO | DONE |
| 5 | Integrasi titik peta CSV ke Google Spreadsheet terbaru | PENDING FINAL |
| 6A | Izin akses akun Admin HO | DONE |
| 6B | Penambahan keterangan foto laporan manual dan otomatis, misalnya Foto 1 – Toko Tampak Luar | UNVERIFIED |
| 7 | Pembatasan pencarian laporan dan toko berdasarkan cabang kecuali pengguna berwenang lintas cabang | FINAL VALIDATION |
| 8 | Penyempurnaan parameter gempa, laporan, dan pembatasan notifikasi | DONE TECHNICAL |
| 9 | Perbaikan tampilan Dashboard dan indikator warna | FINAL VALIDATION |
| 10 | Layer Tiket AHO pada Peta SPARTA SIAGA | Implementasi tersedia; FINAL VALIDATION |
| 11 | Responsive laptop, HP, dan tablet | FINAL VALIDATION |
| 12 | Perbaikan titik Sidoarjo dan filter titik cabang | UNVERIFIED |

Deadline 11 Oktober 2026 merupakan deadline historis yang diberikan atasan agar pengerjaan terfokus.

Belum terdapat bukti yang cukup untuk menyatakan bahwa seluruh kriteria Production terpenuhi tepat pada deadline tersebut.

Nomor 6A dan 6B berasal dari dua nomor 6 pada daftar tugas asli pengguna.

---

# 12. URGENT TO DO LIST AWAL

| No. | Task | Status |
|---|---|---|
| 1 | Membuat data mentah dari JSON gempa BMKG dalam Excel | UNVERIFIED |
| 2 | Menambahkan foto existing pada detail dan PDF laporan | PENDING |
| 3 | Memperbaiki preview dan download PDF | PENDING |
| 4 | Backup foto melalui Google Drive dan menampilkannya pada detail laporan | ON PROGRESS terkait integrasi Drive |

Analisis parameter gempa sudah selesai, tetapi deliverable Excel data mentah merupakan pekerjaan berbeda.

Jangan menganggap file Excel sudah tersedia tanpa verifikasi.

Data Excel minimal mencakup:

- Event ID.
- Tanggal dan waktu.
- Latitude.
- Longitude.
- Magnitude.
- Depth.
- Wilayah.
- Informasi dirasakan jika tersedia.
- Informasi potensi tsunami jika tersedia.
- Sumber data.
- Referensi asal JSON/katalog.

Jika mengambil histori satu tahun, pastikan cakupan katalog mendukung periode tersebut. Endpoint gempa terkini tidak otomatis mencakup seluruh histori satu tahun.

---

# 13. TO DO LIST — INTEGRASI SPARTA SIAGA

Pekerjaan ini sebelumnya aktif, tetapi sebagian besar ditahan untuk menyelesaikan kebutuhan urgent.

Konteks lengkap integrasi Portal (tujuan, alur SSO dan provisioning, perilaku per event, progres, blocker, perbedaan dokumentasi dan kode): [SIAGA_PORTAL_INTEGRATION_MASTER_CONTEXT.md](./SIAGA_PORTAL_INTEGRATION_MASTER_CONTEXT.md).

| No. | Task | Status awal | Status terakhir |
|---|---|---|---|
| 1 | Finalisasi konfigurasi dan keamanan Development dan Production | FINAL VALIDATION | DONE TECHNICAL; live validation tetap diperlukan |
| 2 | Integrasi identitas, user, role, dan hak akses dengan Portal SPARTA | ON PROGRESS | PAUSED |
| 3 | Integrasi master cabang dan filter berdasarkan kode cabang | ON PROGRESS | PAUSED |
| 4 | Integrasi master toko dan otomatisasi sinkronisasi Portal | ON PROGRESS | PAUSED |
| 5 | Integrasi master fasilitas melalui CarbonTrack dan Portal | ON PROGRESS | PAUSED |
| 6 | Penyesuaian database, tampilan, dan fungsi internal SIAGA | DONE — INTERNAL SIAGA | DONE — INTERNAL SIAGA |
| 7 | Pengujian, migration, deployment, dan monitoring integrasi | ON PROGRESS | PAUSED |

## 13.1 Konteks integrasi user

Portal SPARTA ditargetkan sebagai sumber identitas, SSO, role, dan akses cabang.

Audit sebelumnya mencakup 584 pengguna SIAGA.

Angka tersebut merupakan snapshot audit, bukan jumlah pengguna terkini yang telah diverifikasi ulang.

Jangan membuat assignment atau grant berdasarkan asumsi apabila identitas belum cocok dengan Portal.

## 13.2 Master data

Master cabang dan toko harus menggunakan identitas atau kode resmi yang stabil.

Jangan membentuk kode cabang dengan mengambil beberapa huruf pertama nama cabang.

Pastikan mapping:

- Identitas cabang.
- Kode cabang.
- Nama cabang.
- Identitas toko.
- Kode toko.
- Koordinat.
- Fasilitas.
- Scope pengguna.

## 13.3 Deferred migration

Migration yang berkaitan dengan integrasi Portal:

- 018_user_sync_metadata_and_sso_status.
- 020_sparta_user_provisioning_stage.
- 021_sparta_master_conversion_stage.

Migration tersebut tidak diaktifkan pada database dummy saat ini.

Jangan menjalankannya hanya untuk menyelesaikan kebutuhan ekosistem dummy.

---

# 14. TO DO LIST — IMPROVEMENT DISASTER MONITORING

## 14.1 Tujuan

Memperluas SPARTA SIAGA agar mampu memonitor peringatan dini cuaca ekstrem dan potensi bencana non-gempa.

Jangan mengubah ulang algoritma gempa V1 + MMI dalam scope ini.

## 14.2 Task list

| No. | Task | Status |
|---|---|---|
| 1 | Evaluasi sumber data, akurasi, biaya, dan lisensi API | DONE — ANALISIS AWAL |
| 2 | Audit dan perbaikan integrasi API cuaca dan banjir existing | ON PROGRESS — AUDIT |
| 3 | Integrasi BMKG untuk monitoring peringatan dini cuaca ekstrem dan non-gempa | PENDING |
| 4 | Kategorisasi bencana dan filter notifikasi berdasarkan kata kunci, tingkat ancaman, validitas | PENDING |
| 5 | Identifikasi toko/fasilitas terdampak berdasarkan koordinat dan cakupan wilayah | PENDING untuk non-gempa |
| 6 | Pengembangan Alert Center, Monitoring Map, dan otomatisasi notifikasi | PENDING untuk improvement non-gempa |
| 7 | Integrasi peringatan dini dengan verifikasi dan laporan insiden existing | PENDING |
| 8 | Pengujian, evaluasi akurasi, deployment, dan monitoring | PENDING |

## 14.3 Sumber data yang dibahas

- BMKG Gempa.
- USGS.
- BMKG Nowcasting.
- Open-Meteo Weather.
- Open-Meteo Flood.
- PetaBencana.
- RainViewer.

Sumber dan status integrasi masing-masing perlu diperiksa berdasarkan codebase terbaru.

Analisis awal API telah dibahas dalam laporan kepada mentor, termasuk:

- 5W+1H.
- Perbandingan API.
- Keakuratan data.
- Biaya.
- Lisensi.
- Simulasi pemanfaatan.

Preferensi pengguna adalah mempertahankan solusi yang tidak menambah biaya sejauh penggunaan tersebut memang diizinkan oleh lisensi dan batas API.

Jangan menyatakan API gratis untuk penggunaan komersial tanpa verifikasi.

## 14.4 Temuan audit awal

Alert Center existing telah mengenal filter heavy_rain, tetapi data pada audit sebelumnya masih berasal dari API gempa sehingga filter tersebut dapat menghasilkan data kosong.

Gunakan Alert Center existing sebagai fondasi.

Tidak perlu membuat halaman baru dari awal jika komponen existing dapat dikembangkan.

## 14.5 Target flow non-gempa

1. Ambil peringatan dini resmi.
2. Validasi sumber dan masa berlaku informasi.
3. Kategorisasi jenis bencana.
4. Analisis tingkat ancaman.
5. Filter kata kunci dan validitas informasi.
6. Identifikasi cakupan wilayah peringatan.
7. Cocokkan dengan koordinat toko/fasilitas.
8. Tentukan prioritas.
9. Cegah duplikasi peringatan.
10. Tampilkan pada Monitoring Map dan Alert Center.
11. Kirim notifikasi sesuai kebijakan yang disetujui.
12. Integrasikan dengan mekanisme verifikasi dan laporan existing.

Peringatan dini merupakan indikasi potensi, bukan bukti bahwa insiden telah terjadi.

Sebelum otomatisasi notifikasi non-gempa diaktifkan, lakukan pengujian terkontrol atau shadow mode.

Automatic weather alerts masih dinonaktifkan secara default dalam implementasi existing.

---

# 15. TO DO LIST — PENYEMPURNAAN FITUR DAN PERSIAPAN PENGUJIAN

INI ADALAH PRIORITAS AKTIF PROJECT.

| No. | Task | Status |
|---|---|---|
| 1 | Pembuatan ekosistem akun dan toko dummy | ON PROGRESS |
| 2 | Perbaikan preview dan download PDF | PENDING |
| 3 | Integrasi Google Drive sebagai media penyimpanan dokumentasi | ON PROGRESS — ROOM PARALEL |
| 4 | Penambahan foto kondisi existing dan kondisi kejadian pada detail serta PDF | PENDING |
| 5 | Backup dan penampilan kembali foto melalui Google Drive | PENDING FINAL |
| 6 | Integrasi koordinat toko dari Google Spreadsheet terbaru | PENDING |
| 7 | Pengujian seluruh alur menggunakan ekosistem dummy | PENDING |

Tambahan pekerjaan pendukung:

Master Foto Existing Toko — ON PROGRESS.

Pekerjaan Portal dan Improvement Disaster Monitoring tidak menjadi fokus implementasi saat ini.

---

# 16. DUMMY ECOSYSTEM — DETAIL

## 16.1 Tujuan

Menyediakan lingkungan pengujian yang mendekati Production tanpa memengaruhi operasional perusahaan.

Mentor dapat menggunakan akun dummy untuk melakukan:

- Monitoring gempa.
- Pemeriksaan toko.
- Pembuatan laporan.
- Verifikasi.
- Approval.
- Estimasi.
- Monitoring progress.
- Penyelesaian laporan.
- Preview dan download PDF.

## 16.2 Master data

- 8 cabang.
- 30 toko.
- 57 akun.
- 50 role permissions.
- Tidak ada System Administrator dummy.

Distribusi:

| Cabang | Toko | Akun cabang |
|---|---:|---:|
| SIDOARJO | 5 | 7 |
| MANADO | 5 | 7 |
| LOMBOK | 5 | 7 |
| GORONTALO | 5 | 7 |
| CIANJUR | 3 | 7 |
| PALEMBANG | 3 | 7 |
| BATAM | 2 | 7 |
| BANJARMASIN | 2 | 7 |
| Total | 30 | 56 |

Ditambah satu HO Admin sehingga total akun menjadi 57.

Role per cabang:

- BMC.
- BMS.
- BES.
- BEC.
- BBS.
- BBC.
- BnM Manager (bm).

HO Admin dummy menggunakan business_role admin, scope HO, system_role USER.

HO Admin dummy bukan System Administrator.

## 16.3 Dasar pemilihan lokasi

Dataset analisis sebelumnya mencakup 21.550 toko dari 28 cabang.

Pemilihan dummy mempertimbangkan histori gempa untuk mendapatkan variasi skenario pengujian.

Kelompok relatif:

- Tinggi: Sidoarjo, Manado, Lombok, Gorontalo.
- Menengah: Cianjur, Palembang.
- Rendah: Batam, Banjarmasin.

Kelompok tersebut merupakan desain skenario berdasarkan analisis sebelumnya, bukan klasifikasi resmi bahaya gempa BMKG untuk seluruh cabang.

## 16.4 Daftar koordinat toko dummy

| Kode | Cabang | Nama lokasi dummy | Latitude | Longitude |
|---|---|---|---:|---:|
| DMY001 | SIDOARJO | Reo | -8.31116 | 120.48521 |
| DMY002 | SIDOARJO | Ruteng | -8.59199 | 120.44227 |
| DMY003 | SIDOARJO | Soa Ngada | -8.69880 | 121.03425 |
| DMY004 | SIDOARJO | Labuan Bajo | -8.48918 | 119.89659 |
| DMY005 | SIDOARJO | Kupang | -10.14772 | 123.63231 |
| DMY006 | MANADO | Bitung | 1.44316 | 125.19079 |
| DMY007 | MANADO | Lembeh | 1.43097 | 125.19867 |
| DMY008 | MANADO | Manado Kota | 1.47824 | 124.83465 |
| DMY009 | MANADO | Minahasa | 1.14700 | 124.82895 |
| DMY010 | MANADO | Boltim | 0.68097 | 124.56449 |
| DMY011 | LOMBOK | Sambelia | -8.38389 | 116.69317 |
| DMY012 | LOMBOK | Belanting | -8.30494 | 116.62825 |
| DMY013 | LOMBOK | Mujur | -8.76073 | 116.35196 |
| DMY014 | LOMBOK | Moyo Sumbawa | -8.51115 | 117.49759 |
| DMY015 | LOMBOK | Mataram | -8.63835 | 116.09394 |
| DMY016 | GORONTALO | Kulango | 1.15568 | 121.41268 |
| DMY017 | GORONTALO | Matinan | 1.05884 | 121.68161 |
| DMY018 | GORONTALO | Paleleh | 1.03890 | 121.95005 |
| DMY019 | GORONTALO | Sumalata | 0.98323 | 122.42508 |
| DMY020 | GORONTALO | Taludaa | 0.33733 | 123.46299 |
| DMY021 | CIANJUR | Tegal Buleud | -7.42312 | 106.72201 |
| DMY022 | CIANJUR | Agrabinta | -7.41761 | 106.90025 |
| DMY023 | CIANJUR | Cikidang | -6.91537 | 106.61089 |
| DMY024 | PALEMBANG | Manna | -4.46565 | 102.90269 |
| DMY025 | PALEMBANG | Ketahun | -3.36118 | 101.83651 |
| DMY026 | PALEMBANG | Bengkulu Kota | -3.82506 | 102.29349 |
| DMY027 | BATAM | Nagoya | 1.14439 | 104.00614 |
| DMY028 | BATAM | Batu Aji | 1.03628 | 103.97623 |
| DMY029 | BANJARMASIN | Antasari | -3.32861 | 114.60261 |
| DMY030 | BANJARMASIN | Banjarbaru | -3.44307 | 114.74920 |

Nama cabang merupakan mapping operasional dummy yang telah dipilih sebelumnya, bukan semata-mata nama wilayah geografis.

Jangan mengubah mapping atau koordinat tersebut tanpa persetujuan.

Source of truth:

data/dummy/stores-dummy.csv

lib/dummy/dummy-master-fixture.ts

## 16.5 Database dummy

Database: siaga_dummy.

PostgreSQL server: Dokploy.

Versi yang tercatat saat provisioning: PostgreSQL 18.6.

Role:

- siaga_dummy_migrator: migration, DDL, seed, reset.
- siaga_dummy_app: runtime aplikasi dengan hak minimum.

Kedua role bukan superuser dan tidak mempunyai CREATEDB, CREATEROLE, REPLICATION, atau BYPASSRLS.

Database dummy memiliki:

- 17 migration.
- 38 tabel setelah provisioning tabel runtime.
- 30 stores.
- 57 users.
- 50 role permissions.

Administrator telah mengonfirmasi migration, seeding, dan validasi master data selesai.

Jangan mengulang migration atau seeding tanpa alasan yang jelas.

## 16.6 Isolasi pg_hba.conf

Aturan existing yang telah disiapkan untuk dummy:

local siaga_dummy siaga_dummy_app,siaga_dummy_migrator scram-sha-256

host siaga_dummy siaga_dummy_app,siaga_dummy_migrator 127.0.0.1/32 scram-sha-256

host siaga_dummy siaga_dummy_app,siaga_dummy_migrator ::1/128 scram-sha-256

local all siaga_dummy_app,siaga_dummy_migrator reject

host all siaga_dummy_app,siaga_dummy_migrator 0.0.0.0/0 reject

host all siaga_dummy_app,siaga_dummy_migrator ::/0 reject

Aturan tersebut membatasi role dummy agar hanya terhubung ke database dummy melalui localhost PostgreSQL.

Koneksi dari container aplikasi dummy melalui jaringan Docker privat belum disiapkan.

Nantinya, administrator perlu menambahkan aturan akses terbatas untuk role siaga_dummy_app dari jaringan privat yang telah diverifikasi, di atas aturan reject.

Jangan membuka port database ke publik.

Jangan mengubah pg_hba.conf secara langsung melalui AI.

## 16.7 SQL bundle

Migration bundle:

database/dummy/bundles/siaga_dummy_migrations_001_to_017.sql

SHA-256 terakhir yang tercatat:

84c4501a9e1e4375d11271b42731cb838452df48f05f528cb9347329899be1f2

Seed bundle:

database/dummy/bundles/siaga_dummy_seed.sql

SHA-256 terakhir yang tercatat:

06a3a9b4f907bcc6b6444e619a3ae013fb965b527688ef9b4a85b784e95ec456

File kredensial akun dummy tersimpan lokal di:

scratch/siaga-dummy-accounts.credentials.local

File tersebut dan SQL seeding berisi hash password dikecualikan dari Git.

Jangan membaca atau menampilkan isi kredensial kepada AI.

Generator seed:

- Menggunakan ulang kredensial yang valid.
- Memeriksa kecocokan plaintext dan hash secara lokal.
- Tidak mengganti password secara otomatis.
- Menolak eksekusi jika hash database tidak cocok.
- Rotasi hanya dilakukan melalui mekanisme eksplisit yang disetujui.

## 16.8 Runtime dan autentikasi

Implementasi teknis yang sudah tersedia:

- Environment dummy eksplisit.
- Database pool dummy.
- Verifikasi nama database dan current_user.
- Penolakan fallback ke database actual.
- Penolakan akses pool Production dari runtime dummy.
- Login kredensial dummy menggunakan bcrypt.
- Rate limiting login.
- Pemblokiran Quick Login.
- Pemblokiran Portal SSO pada dummy.
- Pemisahan cookie.
- Pemisahan JWT secret.
- Pemisahan refresh token.
- Validasi environment session.
- Logout independen.
- Banner EKOSISTEM DUMMY.
- Pemisahan storage.
- Pencegahan external side effects.
- Guard non-DDL untuk runtime role.

Cookie actual:

- siaga_session
- siaga_refresh

Cookie dummy:

- siaga_dummy_session
- siaga_dummy_refresh

Cookie dummy menggunakan path /pengujian saat deployment subpath.

## 16.9 Environment variable dummy

Gunakan placeholder. Jangan mengisi atau menyertakan nilai rahasia pada dokumen handover.

APP_ENV=dummy

SPARTA_ENVIRONMENT=dummy

NEXT_PUBLIC_SPARTA_ENVIRONMENT=dummy

SPARTA_APP_BASE_PATH=/pengujian

NEXT_PUBLIC_APP_BASE_PATH=/pengujian

NEXT_PUBLIC_APP_URL=https://siaga.sparta-alfamart.web.id/pengujian

APP_BASE_URL=https://siaga.sparta-alfamart.web.id/pengujian

SPARTA_DUMMY_DATABASE_URL=[SECRET_FROM_ADMIN]

SPARTA_DUMMY_JWT_SECRET=[DISTINCT_RANDOM_SECRET]

SPARTA_DUMMY_PRIVATE_STORAGE_ROOT=/app/storage-dummy

SPARTA_AUTONOMOUS_WORKER_ENABLED=false

Environment actual tidak boleh diwariskan sembarangan ke container dummy.

Build-time dan runtime environment wajib konsisten.

## 16.10 Routing dan PWA

Sekitar 101 pemanggilan API root-relative sebelumnya menjadi blocker akses /pengujian.

Pekerjaan routing tersebut telah diselesaikan secara teknis.

Perubahan meliputi:

- Helper withAppBasePath.
- API calls.
- Redirect.
- Navigasi.
- Upload.
- Download.
- PDF.
- Media.
- Avatar.
- Static assets.
- Cookie path.
- Healthcheck.

Next.js Link dan router harus mengikuti mekanisme basePath existing agar tidak terjadi double prefix.

Service Worker actual telah diperbarui secara teknis ke V3.

V3 dirancang untuk mengecualikan:

- /pengujian.
- /pengujian/*.
- Request terkait halaman dummy.
- Broadcast push ke tab dummy.
- Notification click yang tidak sesuai.

Dummy tidak mendaftarkan PWA atau Web Push sendiri.

Karena actual dan dummy menggunakan origin yang sama, isolasi browser masih perlu diuji secara nyata.

Nama cookie yang berbeda tidak menjadikan kedua aplikasi sebagai security origin yang berbeda.

Sebelum membuka akses mentor:

- Production actual harus menerima Service Worker V3.
- Browser harus menerima update tersebut.
- Lakukan pengujian actual dan dummy pada browser yang sama.
- Pastikan dummy tidak dapat membaca atau mengubah data actual.
- Pastikan tidak ada request operasional dummy yang menuju API actual.
- Uji browser dengan Service Worker lama.
- Periksa seluruh jalur navigasi dan sesi.

## 16.11 Docker dan Dokploy

Konfigurasi Docker telah disesuaikan secara teknis untuk mendukung actual dan dummy.

Target reverse proxy:

Router actual:

Host siaga.sparta-alfamart.web.id menuju container actual.

Router dummy:

Host yang sama dengan Path /pengujian atau PathPrefix /pengujian/ menuju container dummy.

Router dummy menggunakan prioritas lebih tinggi.

Jangan menggunakan StripPrefix karena Next.js dummy menggunakan basePath /pengujian.

Target port internal existing: 3004.

Healthcheck dummy:

/pengujian/api/health/live

Volume dummy:

/app/storage-dummy

Status:

- Next.js build actual: PASS.
- Next.js build dummy: PASS.
- Dockerfile readiness: DONE TECHNICAL.
- Full docker build: belum terverifikasi.
- Provisioning container dummy: PENDING.
- Private network PostgreSQL: PENDING.
- Traefik live routing: PENDING.
- Browser E2E: PENDING.
- Deployment Service Worker V3: belum terverifikasi live.

---

# 17. WORKER DUMMY — CURRENT ACTIVE TASK

INI ADALAH TAHAP IMPLEMENTASI BERIKUTNYA.

## 17.1 Prinsip

Worker dummy tetap menggunakan kejadian gempa aktual dari BMKG/USGS.

Worker dummy tidak mengambil tiket gempa dari database actual.

Sumber bencananya nyata, tetapi ekosistem penanganannya dummy.

Actual:

BMKG/USGS → V1 + MMI → master toko actual → database siaga.

Dummy:

BMKG/USGS → V1 + MMI yang sama → 30 toko dummy → database siaga_dummy.

## 17.2 Target implementasi

- Worker khusus dummy.
- Menggunakan getDummyDbPool().
- Validasi database siaga_dummy dan role siaga_dummy_app.
- Mengambil master toko dummy dari database dummy.
- Tidak fallback ke CSV master actual.
- Menggunakan executeEarthquakeV1MmiWorkflow().
- Menggunakan parameter V1 dan MMI existing.
- Mempertahankan freshness, deduplikasi, decision window, dan pending workflow.
- Menyimpan earthquake event, ShakeMap, facility intensity, tiket, dan notifikasi internal pada database dummy.
- Memiliki advisory lock.
- Mencegah cycle overlap.
- Memiliki heartbeat dan healthcheck.
- Memiliki graceful shutdown dan retry.
- Menjaga persistensi workflow setelah restart.

## 17.3 Efek samping yang dilarang

Worker dummy tidak boleh:

- Membaca database siaga actual.
- Membaca Aiven sebagai fallback.
- Menyalin tiket actual.
- Mengirim email SMTP actual.
- Mengirim WhatsApp actual.
- Mengirim Web Push actual.
- Menjalankan approval email outbox actual.
- Menjalankan sinkronisasi master toko actual.
- Menjalankan Portal provisioning.
- Mengakses Maintenance atau Engineering actual.
- Mengakses storage actual.
- Mengaktifkan automatic weather alerts.

Notifikasi in-app pada database dummy diperbolehkan.

## 17.4 Aktivasi worker

Gunakan flag khusus dummy yang terpisah dari flag worker actual.

Usulan nama:

SPARTA_DUMMY_EARTHQUAKE_WORKER_ENABLED

Default false.

Nama tersebut merupakan usulan implementasi, belum dikonfirmasi tersedia pada commit terakhir.

SPARTA_AUTONOMOUS_WORKER_ENABLED tetap khusus actual dan tidak boleh digunakan untuk mengaktifkan worker dummy.

## 17.5 Pengujian worker

Cakupan:

- Official BMKG/USGS fixture.
- Magnitudo di bawah 4.
- Magnitudo 4 dan lebih.
- MMI 5,8.
- MMI 6,0.
- MMI lebih dari 6,0.
- MMI lengkap.
- MMI parsial.
- MMI tidak tersedia.
- Fallback V1.
- Toko di luar V1 dengan official MMI yang memenuhi syarat.
- Gempa tanpa toko terdampak.
- Pending workflow saat live feed terganggu.
- Restart.
- Concurrency.
- Deduplikasi.
- Penolakan data toko non-dummy.
- Penolakan akses database actual.
- Notifikasi internal tanpa pengiriman eksternal.
- Regression worker actual.

Replay histori gempa dapat digunakan untuk pengujian terkendali, tetapi tidak boleh diaktifkan otomatis pada worker live.

## 17.6 Status terakhir

Prompt implementasi worker dummy sudah disiapkan.

Namun, pada pemeriksaan GitHub terakhir, worker dummy belum terlihat dalam commit baru.

Source code terakhir masih memblokir worker pada mode dummy.

Status: NEXT / ON PROGRESS.

Jangan menyatakan worker dummy telah selesai sebelum menerima hasil implementasi atau commit terbaru yang dapat diverifikasi.

---

# 18. PDF REPORT IMPROVEMENT

## 18.1 Permasalahan

Pengguna melaporkan bahwa PDF existing belum dapat diproses dengan benar untuk preview maupun download.

Penyesuaian routing PDF untuk /pengujian telah dilakukan, tetapi bukan berarti permasalahan generator PDF sudah selesai.

## 18.2 Target

- Preview PDF dapat dibuka.
- Download PDF menghasilkan file valid.
- Informasi laporan lengkap.
- Dokumentasi foto dapat ditampilkan.
- Mendukung laporan manual dan otomatis.
- Mendukung actual dan dummy.
- PDF dummy memiliki penanda pengujian.
- Mempertahankan desain PDF existing.

Informasi yang perlu tersedia sesuai jenis dan status laporan:

- Identitas laporan.
- Identitas lokasi.
- Kategori insiden.
- Waktu kejadian.
- Informasi pemeriksaan.
- Hasil verifikasi.
- Dokumentasi.
- Estimasi apabila tersedia.
- Progress apabila tersedia.
- Approval.
- Penyelesaian.

Status: PENDING untuk penyelesaian masalah utama PDF.

---

# 19. GOOGLE DRIVE INTEGRATION

## 19.1 Tujuan

Menggunakan Google Drive sebagai media penyimpanan dokumentasi foto laporan SIAGA.

Pekerjaan berjalan secara paralel di room lain.

Jangan menganggap integrasi sudah selesai hanya karena master foto telah berhasil di-upload.

## 19.2 Target mekanisme

Upload foto → validasi → Google Drive → simpan file ID dan metadata pada database → tampilkan kembali melalui endpoint terautentikasi → detail laporan dan PDF.

Ketentuan:

- Mengikuti pola integrasi SPARTA Engineering/Maintenance sebagai referensi.
- Menggunakan akses OAuth yang telah diizinkan.
- Folder SIAGA actual dan dummy terpisah.
- Identitas penyimpanan dummy yang terpisah lebih disukai apabila tersedia.
- Tidak mengakses atau mengubah file modul lain.
- Tidak membuka file menjadi public tanpa persetujuan.
- Menjaga file original.
- Menggunakan preview teroptimasi jika diperlukan.
- Menjaga hubungan file dengan laporan dan hak akses.
- Tidak membutuhkan folder Development permanen dalam rancangan saat ini.

## 19.3 Status

ON PROGRESS — room Google Drive.

Status implementasi terbaru perlu diperoleh dari room tersebut atau commit terkait.

Jangan mengambil alih perubahan Google Drive ketika sedang dikerjakan oleh agent lain.

---

# 20. BEFORE, DURING, AFTER PHOTO EVIDENCE

## 20.1 Tujuan

Menampilkan perbandingan kondisi toko ketika masih baik, ketika terjadi insiden, dan setelah penanganan selesai.

Contoh:

Laporan kemalingan.

Petugas mengunggah foto pintu toko yang rusak.

Sistem menampilkan foto existing pintu tersebut ketika masih dalam kondisi baik, sehingga dapat dibandingkan.

## 20.2 Kategori

Before:

- Foto existing dari Master Foto Existing Toko.
- Referensi kondisi sebelum kejadian.

During:

- Foto yang diunggah saat kejadian atau pemeriksaan.
- Bukti kondisi actual saat insiden.

After:

- Foto setelah penanganan.
- Bersumber dari progress atau completion evidence jika tersedia.

Ketiga kelompok ditampilkan pada detail laporan dan PDF sesuai kebutuhan serta ketersediaan data.

Foto Before yang belum tersedia tidak boleh menghambat pembuatan laporan.

Foto After tidak boleh dipaksakan jika laporan belum memasuki tahap penyelesaian.

## 20.3 Keterangan foto

Saat upload dokumentasi manual maupun otomatis, tampilkan keterangan foto yang sesuai.

Contoh:

Foto 1 – Toko Tampak Luar.

Jenis foto lain mengikuti kategori pemeriksaan yang telah disetujui.

Jangan menetapkan seluruh kategori foto sebagai mandatory tanpa verifikasi business rule.

Status fitur: PENDING / UNVERIFIED sesuai bagian terkait.

---

# 21. MASTER FOTO EXISTING TOKO

## 21.1 Definisi

Master Foto Existing Toko merupakan kumpulan dokumentasi kondisi normal toko perusahaan.

Master ini digunakan untuk mendukung kategori Before pada laporan SIAGA.

Berbeda dari foto laporan kejadian.

## 21.2 Struktur

STORE PHOTOS

→ Regional

→ Cabang

→ Kode Toko dan Nama Toko

→ Foto dan folder berdasarkan jenis dokumentasi

Contoh kategori folder yang pernah ditemukan:

7_Toilet

Gunakan kode toko sebagai identitas utama lookup.

Jangan mengandalkan nama toko saja.

## 21.3 Proses persiapan data

Pekerjaan dilakukan dengan:

- Download arsip ZIP secara bertahap.
- Ekstraksi lokal.
- Penggabungan struktur folder.
- Validasi agar tidak terjadi overwrite yang salah.
- Upload ke Google Drive melalui Rclone.
- Pemeriksaan jumlah file dan kesesuaian hasil upload.
- Penghapusan salinan lokal hanya setelah upload terverifikasi.

Tidak perlu mengembangkan dukungan ZIP dalam aplikasi SIAGA karena keputusan saat ini adalah mengekstrak dan mengunggah folder secara langsung.

## 21.4 Checkpoint upload yang diketahui

Rclone remote:

store-photos:

Regional 1:

- Upload selesai.
- 29,334 GiB.
- 38.633 file.
- 0 differences pada validasi yang dilaporkan.

Regional 2:

- Terdapat pengerjaan upload/pemeriksaan.
- Ukuran yang pernah tercatat pada remote: 39,424 GiB.
- Jumlah objek yang pernah tercatat: 36.506.
- Status final perlu diverifikasi dari room Google Drive sebelum menyatakan selesai.

Regional lainnya masih dalam proses persiapan atau upload berdasarkan checkpoint sebelumnya.

Kapasitas penyimpanan lokal menjadi kendala sehingga pengerjaan dilakukan bertahap.

Jangan menganggap semua regional sudah selesai.

## 21.5 Integrasi ke aplikasi

Setelah foto tersedia:

1. Lakukan indexing folder.
2. Identifikasi kode toko.
3. Cocokkan dengan master toko SIAGA.
4. Identifikasi kategori foto.
5. Validasi mapping ambigu.
6. Simpan referensi file yang diperlukan.
7. Tampilkan foto pada detail laporan.
8. Sertakan pada PDF.
9. Terapkan permission.
10. Uji penanganan foto missing atau tidak valid.

Integrasi final Master Foto Existing dijadwalkan setelah proses upload data terkait siap.

Pengerjaan dummy dan PDF dapat tetap dilakukan tanpa menunggu seluruh upload nasional selesai.

---

# 22. GOOGLE SPREADSHEET — MASTER KOORDINAT

Spreadsheet yang ditentukan:

https://docs.google.com/spreadsheets/d/1wvweYqTkS4PA1WKXARRn-vubv7qn6lqISHiSdKSZKcg/edit#gid=1609640061

Spreadsheet ID:

1wvweYqTkS4PA1WKXARRn-vubv7qn6lqISHiSdKSZKcg

GID:

1609640061

Tujuan:

Menggunakan koordinat toko terbaru sebagai dasar Monitoring Map dan penilaian kebencanaan.

Target proses:

- Membaca Spreadsheet melalui akses yang diizinkan.
- Validasi kode toko.
- Validasi latitude dan longitude.
- Identifikasi duplikasi.
- Identifikasi perubahan koordinat.
- Pencocokan dengan master toko existing.
- Sinkronisasi koordinat ke actual.
- Tidak menimpa master dummy.
- Tidak mengubah identitas toko/cabang tanpa aturan yang jelas.

Kendala sebelumnya:

Akses Spreadsheet melalui connector mengalami permission error.

Lakukan verifikasi akses OAuth dan hak baca secara lokal melalui mekanisme yang diizinkan.

Jangan membuka Spreadsheet menjadi public hanya untuk menyelesaikan permission error.

Status: PENDING FINAL.

---

# 23. GITHUB CHECKPOINT

Terakhir diperiksa pada 1 Desember 2026.

Repository:

buildingprocess25/Sparta_Siaga

Branch dev:

67de21d988f58b395812f7e9f2cb8559406ec8eb

Commit message:

feat(siaga): complete dummy subpath routing, PWA isolation and Docker readiness

Branch main:

01a36551f77234fa35a77862fb7f02d3e8cd11a4

Commit message:

Merge pull request #10 from buildingprocess25/fix/production-simulation

Riwayat checkpoint dummy:

| Commit | Scope |
|---|---|
| a17236a | Fondasi ekosistem dummy |
| 1b3d650 | Runtime, autentikasi, session dan isolasi dummy |
| 67de21d | Routing /pengujian, PWA dan Docker readiness |

Push commit 67de21d telah berhasil berdasarkan log terminal dan pemeriksaan GitHub.

Perubahan:

- 56 files changed.
- 1.657 insertions.
- 252 deletions.
- Working tree clean pada checkpoint tersebut.

Pada pemeriksaan terakhir belum terdapat commit tambahan worker dummy.

Jika pengguna memberikan commit yang lebih baru, gunakan commit terbaru yang benar-benar terverifikasi.

Jangan menyatakan versi main sama dengan versi container Production tanpa memeriksa deployment.

---

# 24. HASIL PENGUJIAN TERAKHIR

Berdasarkan laporan Antigravity:

| Pengujian | Hasil |
|---|---|
| Unit dan security-related tests | 41/41 PASS |
| Next.js build actual | PASS |
| Next.js build dummy | PASS |
| Typecheck | PASS |
| Targeted ESLint | 0 error |
| ESLint warning | 242 warning yang dilaporkan sebagai existing |
| Git diff --check | PASS |
| Migration bundle validation | PASS pada checkpoint sebelumnya |
| Seed bundle validation | PASS pada checkpoint sebelumnya |

Pengujian dilakukan secara offline, mock, VM simulation, dan loopback lokal.

Belum terverifikasi:

- Full docker build.
- PostgreSQL dummy runtime dari container Dokploy.
- Browser live.
- Service Worker aktual pada origin Production.
- End-to-end actual/dummy.
- Pengujian bisnis seluruh role.
- Deployment final.

Jangan menganggap 41/41 unit test sebagai bukti seluruh UAT sudah selesai.

---

# 25. USER ACCEPTANCE TESTING

Cakupan pengujian akhir:

| No. | Skenario |
|---|---|
| 1 | Login akun dummy seluruh role |
| 2 | Penolakan login silang actual dan dummy |
| 3 | Session dan logout independen |
| 4 | Pembatasan akses berdasarkan role |
| 5 | Pembatasan akses berdasarkan cabang |
| 6 | Monitoring gempa di bawah M4 |
| 7 | Workflow gempa M4 ke atas |
| 8 | Rule A/B/C dan MMI |
| 9 | Penerbitan notifikasi dan laporan |
| 10 | Pencegahan duplikasi setelah restart |
| 11 | Laporan manual |
| 12 | Upload dan preview foto |
| 13 | Verifikasi toko/fasilitas |
| 14 | Approval BnM Manager |
| 15 | Kondisi aman |
| 16 | Kondisi terdampak |
| 17 | Estimasi |
| 18 | Work readiness dan SPK |
| 19 | Progress dan milestone |
| 20 | Completion approval |
| 21 | Case close |
| 22 | HO Monitoring |
| 23 | Search laporan/toko |
| 24 | PDF preview/download |
| 25 | Before/During/After |
| 26 | Google Drive storage dan retrieval |
| 27 | Google Spreadsheet sync |
| 28 | Monitoring Map dan AHO layer |
| 29 | Filter cabang dan titik Sidoarjo |
| 30 | Responsive laptop/tablet/HP |
| 31 | PWA actual versi lama dan baru |
| 32 | Isolasi API, storage, dan database |
| 33 | Tidak ada notifikasi eksternal dummy |
| 34 | Regression Production actual |
| 35 | Regression Development |

Gunakan fixture atau replay histori terkontrol untuk menguji alur gempa tanpa harus menunggu kejadian baru.

Seluruh pengujian mutasi dilakukan pada ekosistem dummy atau lingkungan lokal terisolasi.

---

# 26. CURRENT PROJECT STATUS

## 26.1 DONE / DONE TECHNICAL

- Analisis parameter gempa.
- Tabel V1.
- Workflow official MMI.
- Decision window 10 menit.
- Fondasi laporan otomatis dan manual.
- Fondasi role dan permission.
- Hak akses Admin HO sesuai scope yang disetujui.
- Environment safety implementation.
- Pembuatan database dummy.
- Pemisahan role PostgreSQL.
- Pengamanan awal pg_hba.conf.
- Migration 001–017.
- Provisioning 38 tabel.
- Master 8 cabang.
- Master 30 toko.
- Master 57 akun.
- Seeding dan validasi master dummy.
- Generator seed dengan reuse kredensial.
- Database runtime dummy.
- Login dummy.
- Pemisahan session.
- Pemblokiran external side effects.
- Routing /pengujian.
- Penyesuaian Service Worker V3.
- Docker packaging readiness.
- Next.js dual build.
- Commit dan push hingga 67de21d.

Status DONE TECHNICAL tidak berarti sudah deployed.

## 26.2 ON PROGRESS

Pekerjaan utama:

- Implementasi worker monitoring gempa dummy.
- Penyelesaian ekosistem dummy hingga siap UAT.

Pekerjaan paralel:

- Integrasi Google Drive.
- Persiapan dan upload Master Foto Existing Toko.

## 26.3 PENDING

- Verifikasi implementasi worker dummy terbaru.
- Full Docker build.
- Provisioning container dummy.
- Private network PostgreSQL.
- Reverse proxy Traefik.
- Deployment Service Worker V3.
- Pengujian browser.
- Perbaikan PDF.
- Backup dan retrieval foto laporan.
- Finalisasi upload Master Foto Existing.
- Mapping foto existing.
- Before/During/After.
- Sinkronisasi Spreadsheet terbaru.
- UAT seluruh alur.
- Pembukaan akses /pengujian untuk mentor.

## 26.4 PAUSED

- Integrasi identitas Portal SPARTA.
- Integrasi master cabang Portal.
- Integrasi master toko Portal.
- Integrasi fasilitas CarbonTrack.
- Migration lanjutan Portal.
- Finalisasi deployment integrasi Portal.
- Implementasi lanjutan monitoring kebencanaan non-gempa.

## 26.5 FINAL VALIDATION / UNVERIFIED

- Seluruh standardisasi UI Maintenance.
- Responsive semua perangkat.
- Seluruh pembatasan search lintas cabang.
- Implementasi final warna Dashboard.
- Layer AHO live.
- Perbaikan titik cabang Sidoarjo.
- Filter titik ketika cabang dipilih.
- Keterangan foto upload.
- Deliverable Excel histori gempa.
- Pencapaian deadline 11 Oktober 2026.
- Status upload seluruh regional.
- Versi container Production aktual.

Jangan mengubah status menjadi DONE tanpa bukti.

---

# 27. EXECUTION ROADMAP

Urutan finalisasi yang diusulkan berdasarkan prioritas dan dependensi:

## Phase 1 — Selesaikan ekosistem dummy

1. Verifikasi perubahan worker dummy terbaru.
2. Selesaikan implementasi worker BMKG/USGS.
3. Uji isolasi database dan notifikasi.
4. Full Docker build.
5. Siapkan jaringan privat PostgreSQL.
6. Siapkan container dummy.
7. Lakukan smoke test runtime dan login.

## Phase 2 — Dokumentasi dan master data

1. Selesaikan Google Drive.
2. Selesaikan backup dan retrieval foto.
3. Selesaikan Google Spreadsheet.
4. Perbaiki PDF.
5. Finalisasi upload Master Foto Existing.
6. Lakukan mapping foto existing.
7. Integrasikan Before/During/After.

Pekerjaan tersebut dapat berjalan paralel jika scope dan perubahan file terkendali.

## Phase 3 — UAT dan rollout

1. Uji seluruh akun dan role.
2. Uji seluruh alur laporan manual dan otomatis.
3. Uji dokumentasi dan PDF.
4. Uji pemisahan actual/dummy.
5. Pastikan Production actual menerima Service Worker V3.
6. Pastikan browser lama menerima pembaruan.
7. Konfigurasi routing /pengujian.
8. Lakukan pengujian live terkendali.
9. Buka akses mentor setelah seluruh gate terpenuhi.
10. Dokumentasikan hasil pengujian dan blocker.

## Phase 4 — Lanjutkan integrasi Portal

- Identitas.
- SSO.
- User.
- Role.
- Permission.
- Cabang.
- Toko.
- Fasilitas CarbonTrack.
- Migration dan deployment terkontrol.

## Phase 5 — Improvement Disaster Monitoring

- Audit API existing.
- BMKG Nowcasting.
- Kategorisasi bencana.
- Pencocokan wilayah.
- Alert Center.
- Monitoring Map.
- Pengujian akurasi.
- Otomatisasi notifikasi setelah disetujui.

---

# 28. IMPORTANT SOURCE FILES

Dokumentasi utama:

docs/05-production/DUMMY_ECOSYSTEM_SETUP.md

docs/05-production/URGENT_DEVELOPMENT_TODO_BASELINE.md

docs/05-production/SIAGA_PORTAL_INTEGRATION_MASTER_CONTEXT.md

Environment:

lib/environment-policy.ts

lib/runtime-config.ts

lib/runtime-env-consistency.mjs

lib/db.ts

instrumentation.ts

Dummy:

lib/dummy/dummy-db-guard.ts

lib/dummy/dummy-master-fixture.ts

lib/dummy/dummy-auth.ts

data/dummy/stores-dummy.csv

scripts/dummy/generate-seed-bundle.ts

scripts/dummy/generate-migration-bundle.ts

scripts/dummy/migrate-dummy.ts

scripts/dummy/seed-dummy.ts

scripts/dummy/validate-dummy.ts

scripts/dummy/check-dummy-isolation.ts

scripts/dummy/reset-dummy-transactions.ts

Session dan authentication:

lib/session-config.ts

lib/session-environment.ts

lib/session-service.ts

lib/auth.ts

lib/jwt.ts

proxy.ts

app/api/auth/login/route.ts

app/api/auth/refresh/route.ts

app/api/auth/logout/route.ts

app/api/auth/quick-login/route.ts

app/auth/sso/callback/route.ts

Routing dan PWA:

lib/app-base-path.ts

next.config.mjs

public/sw.js

components/pwa/pwa-register.tsx

components/layout/incident-app-shell.tsx

Worker:

lib/server-daemon.ts

lib/disaster-service.ts

lib/earthquake-v1-parameters.ts

lib/earthquake-v1-mmi-service.ts

lib/official-earthquake-mmi.ts

scripts/worker-daemon.ts

scripts/supervise-web-worker.mjs

scripts/health-combined.mjs

Storage dan PDF:

lib/storage-config.ts

lib/progress-storage.ts

lib/inspection-storage.ts

lib/milestone-storage.ts

app/api/incidents/[id]/export/pdf/route.ts

Docker:

Dockerfile

.dockerignore

Tests:

tests/dummy-ecosystem.test.ts

tests/dummy-runtime-isolation.test.ts

tests/dummy-subpath-pwa-docker.test.ts

tests/dev-readonly-environment.test.ts

tests/sparta-migration-safety.test.mjs

File lain dapat ditemukan melalui audit source code sesuai kebutuhan. Jangan menganggap daftar ini sebagai seluruh file project.

---

# 29. PREFERRED DEVELOPMENT WORKFLOW

Ketika menerima laporan hasil pengerjaan dari Antigravity:

1. Baca hasil implementasi.
2. Cocokkan dengan scope yang disepakati.
3. Periksa hasil test.
4. Identifikasi blocker yang benar-benar material.
5. Jangan mengulang audit seluruh repository tanpa kebutuhan.
6. Jika perlu, verifikasi file tertentu melalui GitHub.
7. Tentukan apakah pekerjaan siap dilanjutkan, perlu diperbaiki, atau siap commit.
8. Berikan langkah berikutnya yang konkret.

Jika membuat prompt untuk coding agent, sertakan:

- Baseline branch dan commit.
- Tujuan.
- Scope.
- File relevan.
- Business rules.
- Security guardrails.
- Pengujian.
- Batasan.
- Expected output.

Jika membuat perubahan:

- Gunakan codebase existing.
- Hindari duplikasi service.
- Hindari global string replacement tanpa memahami konteks.
- Jangan membuat migration jika tidak diperlukan.
- Jangan melakukan redesign tanpa persetujuan.
- Pertahankan kompatibilitas actual.
- Jangan mengganggu pekerjaan paralel.
- Jangan melakukan commit atau push otomatis.

Hasil pekerjaan minimal mencakup:

- Ringkasan perubahan.
- Daftar file yang berubah.
- Business flow setelah perubahan.
- Hasil pengujian.
- Blocker.
- Asumsi.
- Pekerjaan tersisa.
- Update dokumentasi.
- Langkah berikutnya.

Pengguna menginginkan pengerjaan yang sederhana, terfokus, tidak berputar-putar, dan tidak meminta konfirmasi berulang terhadap keputusan yang telah disepakati.

---

# 30. IMMEDIATE NEXT ACTION

Posisi terakhir yang terverifikasi:

Database dummy sudah dibuat dan diisi.

Runtime, login, session, routing /pengujian, isolasi PWA, dan persiapan Docker sudah tersedia dalam source code.

Commit dev terakhir yang terverifikasi:

67de21d988f58b395812f7e9f2cb8559406ec8eb

Pekerjaan berikutnya:

IMPLEMENTASI WORKER MONITORING GEMPA DUMMY.

Worker harus:

- Mengambil sumber BMKG/USGS aktual.
- Menggunakan algoritma V1 + MMI existing.
- Memproses hanya 30 toko dummy.
- Menyimpan hasil hanya pada siaga_dummy.
- Membentuk laporan pemeriksaan dummy.
- Membentuk notifikasi internal dummy.
- Tidak mengirim notifikasi eksternal.
- Tidak menyentuh database actual.
- Tidak mengaktifkan sinkronisasi master actual.

Jika pengguna telah melakukan push yang lebih baru, periksa branch dev terlebih dahulu untuk mengetahui apakah worker sudah diimplementasikan.

Jika implementasi worker telah tersedia, lakukan review terfokus dan lanjutkan ke kesiapan container serta pengujian terisolasi.

Jika belum tersedia, lanjutkan prompt implementasi worker yang telah disiapkan.

JANGAN:

- Mengulang migration.
- Mengulang seeding.
- Membuat ulang login dummy.
- Mengubah /pengujian menjadi subdomain.
- Membuat ulang algoritma gempa.
- Mengaktifkan worker actual pada dummy.
- Mengubah database Portal.
- Mengambil alih pekerjaan Google Drive.
- Melakukan deployment tanpa persetujuan.

---

# 31. ACCURACY AND SOURCE LIMITATIONS

Dokumen ini menggabungkan:

- Kebutuhan bisnis dari pengguna.
- Keputusan yang disepakati.
- Pemeriksaan GitHub.
- Dokumentasi repository.
- Laporan pengujian Antigravity.
- Konfirmasi administrator.
- Catatan pekerjaan paralel.

Tidak semua status merupakan hasil verifikasi langsung pada sistem live.

Perlu dibedakan:

- Database dummy dikonfirmasi selesai oleh administrator.
- Implementasi runtime dan routing diperiksa melalui source code.
- Pengujian 41/41 dan dual build berasal dari laporan Antigravity.
- GitHub terakhir diperiksa pada 1 Desember 2026.
- Worker dummy terbaru belum terverifikasi.
- Status Google Drive dan Master Foto Existing dapat berubah di room lain.
- Production live, konfigurasi Dokploy, seluruh isi Drive, dan UAT terbaru belum diperiksa secara menyeluruh dalam penyusunan dokumen ini.

Jika terdapat bukti baru, update bagian terkait tanpa menghapus riwayat keputusan dan tanpa mengubah status pekerjaan lain secara sembarangan.

END OF MASTER PROJECT CONTEXT.