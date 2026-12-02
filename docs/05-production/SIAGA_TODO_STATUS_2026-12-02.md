# SPARTA SIAGA — Status To Do List per 2 Desember 2026

Status disusun dari [SPARTA_SIAGA_MASTER_CONTEXT.md](./SPARTA_SIAGA_MASTER_CONTEXT.md) §11–§15, [SIAGA_HANDOVER_2026-12-02.md](./SIAGA_HANDOVER_2026-12-02.md), dan pengecekan kode di `dev` (`8af5e23`). Teks tugas memakai daftar asli pengguna.

Arti status:
- **DONE**: selesai sesuai scope.
- BELUM — kode ada, belum diuji: implementasi tersedia di kode, belum diuji di browser/Production.
- BELUM: belum dikerjakan atau belum selesai.

Ringkasan: 9 DONE, 33 BELUM (9 di antaranya kodenya sudah ada dan tinggal diuji).

## To do list

1. buatkan parameter gempa yang nantinya akan cocok untuk diimplementasikan di dalam sparta siaga, artinya kita mesti analisis gempa selama 1 tahun terakhir (sumber bisa dari bmkg). **(DONE)**
2. untuk segala tampilan disesuaikan dengan template sparta maintenance (BELUM — kode ada, belum diuji)
3. deadline tanggal 11 oktober, harus sudah bisa production (notifikasi dan alur laporan berjalan dengan sesuai). berikan pengetesan juga (BELUM — kode ada, belum diuji)
4. hak akses admin ho yang sudah ada **(DONE)**
5. integrasi titik peta yang tadinya berpatok pada file csv sekarang ke spreadsheet yang up to date (BELUM — kode ada di `lib/google-sheets-sync.ts`, sinkronisasi final belum)
6. izin akses akun admin ho **(DONE)**
6. penambahan keterangan pada saat upload photo laporan manual dan auto (foto 1 - toko tampak luar) (BELUM — teks keterangan belum ada di kode)
7. untuk fungsi search laporan maupun toko mesti dibatasi berdasarkan pada cabang nya kecuali admin (BELUM — kode ada, belum diuji)
8. perbaiki parameter gempa dan laporan serta membatasi notifikasi (BELUM — kode ada, belum diuji)
9. perbaikan pada tampilan dashboard (BELUM — kode ada, belum diuji; ambang angka kuning/hijau belum dipastikan)
10. Layer Tiket AHO di Peta SPARTA Siaga (BELUM — kode ada, belum diuji)
11. atur tampilan supaya dapat dinamis dengan hp dan juga tablet selain dengan laptop (BELUM — kode ada, belum diuji)
12. perbaikan titik cabang sidoarjo pada monitoring maps dan juga saat klik titik cabang maka yang tampil hanya titik cabangnya saja (BELUM — tidak ada commit perbaikan khusus)

## URGENT

1. buatkan data mentah dengan dasar dari data json gempa bmkg dan dibuatkan dalam bentuk excel (BELUM — tidak ada file Excel gempa di repo)
2. tambahkan foto existing pada pdf laporan sparta siaga dan di detail laporan, jadi ada kondisi sekarang dan kondisi saat baiknya (BELUM)
3. perbaiki pdf karena masih belum bisa diproses untuk dilihat maupun di download. (BELUM)
4. backup foto di google drive supaya dapat dilihat di dalam detail laporan. (BELUM — sedang dikerjakan di room lain)

## To Do List — Integrasi SPARTA SIAGA

1. Finalisasi konfigurasi dan keamanan environment Development dan Production. **(DONE)**
2. Integrasi identitas, manajemen user, role, dan hak akses dengan Portal SPARTA. **(DONE — LIVE 2 Desember 2026)**
3. Integrasi master data cabang dan penyesuaian filter berdasarkan kode cabang. (BELUM — ditunda, migration `021` terkunci)
4. Integrasi master data toko dan otomatisasi sinkronisasi dari Portal SPARTA. (BELUM — ditunda)
5. Integrasi master data fasilitas SIAGA dengan CarbonTrack melalui Portal SPARTA. (BELUM — ditunda)
6. Penyesuaian database, tampilan, dan fungsi SPARTA SIAGA terhadap master data terbaru. **(DONE — INTERNAL SIAGA)**
7. Pengujian keseluruhan sistem, migration database, deployment production, dan monitoring. (BELUM — tahap user sudah, master data belum)

## To Do List — Improvement Disaster Monitoring SPARTA SIAGA

1. Evaluasi sumber data, keakuratan informasi, biaya, dan lisensi API kebencanaan. **(DONE — ANALISIS AWAL)**
2. Audit dan perbaikan integrasi API cuaca dan banjir existing. (BELUM — sedang diaudit)
3. Integrasi API BMKG untuk monitoring peringatan dini cuaca ekstrem dan potensi bencana non-gempa. (BELUM)
4. Pengembangan kategorisasi bencana dan penyaringan notifikasi berdasarkan kata kunci, tingkat ancaman, dan validitas informasi. (BELUM)
5. Identifikasi potensi toko dan fasilitas terdampak berdasarkan koordinat dan wilayah peringatan bencana. (BELUM)
6. Pengembangan Alert Center, Monitoring Map, dan otomatisasi notifikasi berdasarkan kategori bencana dan cakupan wilayah. (BELUM)
7. Integrasi peringatan dini dengan mekanisme verifikasi dan pelaporan insiden existing. (BELUM)
8. Pengujian keseluruhan sistem, evaluasi keakuratan notifikasi, deployment production, dan monitoring. (BELUM)

## To Do List — Penyempurnaan Fitur dan Persiapan Pengujian SPARTA SIAGA

1. Pembuatan ekosistem akun dan toko dummy untuk pengujian sistem. (BELUM — kode dan database ada; container, Traefik, dan worker dummy belum)
2. Perbaikan preview dan download PDF laporan. (BELUM)
3. Integrasi Google Drive sebagai media penyimpanan dokumentasi. (BELUM — sedang dikerjakan di room lain)
4. Penambahan foto kondisi existing dan kondisi kejadian pada detail serta PDF laporan. (BELUM)
5. Backup dan penampilan kembali foto laporan melalui Google Drive. (BELUM)
6. Integrasi koordinat toko dengan Google Spreadsheet terbaru. (BELUM)
7. Pengujian keseluruhan alur SPARTA SIAGA menggunakan ekosistem dummy tanpa memengaruhi data operasional aktual. (BELUM)

## Rekomendasi urutan kerja

1. **Tugas cepat yang dijalankan pengguna:** rotasi kredensial Portal yang sempat tertempel di percakapan, hapus file kredensial di `scratch/` setelah nilainya aman, beri tahu pemilik Energy soal `CORS_ORIGINS` Portal.
2. **Cek Service Worker v3 di browser nyata:** sudah ter-deploy di Production, belum diverifikasi. Prasyarat membuka ekosistem dummy.
3. **Worker gempa dummy, lalu container `/pengujian`:** membuka jalan menguji 9 item "kode ada, belum diuji" tanpa menyentuh data actual. Dokploy (container, Traefik tanpa StripPrefix, `pg_hba`) dikerjakan pengguna.
4. **Alternatif:** perbaikan preview/download PDF (URGENT 3 dan Penyempurnaan 2), bila keluhan user lebih mendesak.

Bisa dikerjakan kapan saja tanpa saling menunggu: Excel data mentah gempa BMKG, keterangan foto "Foto 1 – Toko Tampak Luar".

## Keputusan pengguna 2 Desember 2026 (setelah status ini disusun)

Urutan di atas ditahan dulu. Pengguna memilih memperbaiki UI dan fitur web yang dirasa belum optimal sebelum kembali ke rekomendasi ini.
