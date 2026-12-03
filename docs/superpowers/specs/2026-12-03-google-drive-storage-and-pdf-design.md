# Google Drive sebagai Penyimpanan Utama dan PDF Format Engineering — Design

Tanggal: 3 Desember 2026. Status: menunggu persetujuan pengguna.

## Maksud

Foto dan file laporan SIAGA saat ini hanya ada di volume container (`/app/storage`). Pengguna ingin file tersimpan di Google Drive perusahaan agar terarsip dan tetap bisa dilihat di detail laporan dan PDF. PDF laporan juga harus mengikuti format laporan sparta-engineering (`C:\buildingprocess25\sparta-engineering\lib\reports\pdf-generator.ts`). Ini juga menutup to-do URGENT No. 3–4 dan Penyempurnaan No. 2–5.

## Keputusan pengguna (3 Des 2026)

1. **Drive sebagai penyimpanan utama.** Semua upload baru masuk Drive; database menyimpan ID file Drive.
2. **File Drive tetap privat.** Tidak dibagikan "siapa saja yang punya link". Petugas (BMS/BMC/BnM, tanpa email perusahaan) melihat foto lewat SIAGA; hanya server SIAGA yang mengakses Drive dengan kredensial OAuth perusahaan.
3. **Drive gangguan:** file disimpan sementara di volume, lalu dipindah otomatis ke Drive saat pulih. Upload petugas tidak boleh gagal hanya karena Drive.
4. **PDF mengikuti format sparta-engineering.**

## Pendekatan

| Pendekatan | Untung | Rugi | Status |
|---|---|---|---|
| Drive di belakang fungsi simpan/baca yang ada (`save*`/`get*` per kategori), dengan tabel registri file dan antrean sinkron | URL foto, endpoint, UI, dan PDF tidak berubah cara pakainya; file lama tetap terbaca | Perlu tabel baru dan worker sinkron | **Dipakai** |
| Ganti semua pemanggil langsung ke Drive | Tidak perlu registri | Sentuh banyak route; file lama dan file tertunda sulit ditangani | Ditolak |
| Tautan publik `lh3.googleusercontent.com` seperti Engineering | Tampil cepat, server ringan | Foto internal toko bisa dibuka siapa saja yang memegang link, tidak bisa dicabut | Ditolak (keputusan 2) |

## Rancangan

### Konfigurasi

- Env (diisi pengguna di Dokploy / `.env.development.local`, tidak pernah di repo): `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`, `GOOGLE_DRIVE_ROOT_FOLDER_ID` (folder khusus SIAGA actual).
- Ekosistem dummy: `GOOGLE_DRIVE_ROOT_FOLDER_ID_DUMMY`, wajib berbeda dari root actual; tanpa itu dummy tetap memakai volume lokal saja.
- Dependensi baru: `googleapis` (sama seperti Engineering), `pdf-lib`.
- Bila env Drive kosong, SIAGA tetap berjalan dengan volume lokal (perilaku sekarang) dan mencatat peringatan.

### Klien Drive (`lib/google-drive/`)

Pola Engineering: OAuth2 + refresh token, server-only. Fungsi: `ensureFolderPath(segments)`, `uploadFile({ folderId, name, mimeType, buffer })`, `downloadFile(fileId)`. Semua panggilan `supportsAllDrives: true`. Tidak ada `permissions.create` (file tidak pernah dibuka publik).

### Struktur folder

```
<root DOKUMEN SPARTA>/<CABANG>/SIAGA/<No. Laporan> - <Nama Lokasi>/
  01 Pemeriksaan/   02 Kesiapan Kerja/   03 Progres/   04 Milestone/
  <No. Laporan> - Laporan Final.pdf
```

Root `DOKUMEN SPARTA` dipakai bersama modul SPARTA lain. Tiap modul punya folder sendiri di dalam folder cabang (`Engineering`, `PJUM Sparta-Maintenance`, `DC Development`, `Toko`), jadi SIAGA memakai folder `SIAGA`. Segmen disanitasi seperti `sanitizeDriveSegment` Engineering. Pencarian folder yang sama dari upload paralel dibagi dalam satu proses agar tidak terbentuk folder ganda.

### Registri file (migration `022_drive_file_registry.sql`)

Tabel `stored_files`: `storage_key` (PK, sama dengan kunci yang dipakai sekarang), `category` (inspection/readiness/progress/milestone/final_pdf), `report_id`, `mime_type`, `file_size`, `original_name`, `drive_file_id` (null sampai tersinkron), `drive_folder_id`, `sync_status` (`SYNCED`/`PENDING`/`FAILED`), `sync_attempts`, `last_error`, `local_path` (null setelah tersinkron dan dibersihkan), timestamps. Dijalankan pengguna lewat `migrate-production.mjs` seperti migration lain.

### Alur simpan

`save*` per kategori tetap dengan signature dan hasil sama (`storageKey`, `url`). Di dalamnya: unggah ke Drive → catat `SYNCED`. Bila Drive gagal/tidak dikonfigurasi → tulis ke volume seperti sekarang → catat `PENDING`. Foto asli dan foto bertanda air tetap disimpan keduanya.

### Alur baca

`get*` per kategori: cari `storage_key` di registri → bila `drive_file_id` ada, unduh dari Drive (cache disk LRU di volume, batas ukuran) → bila belum, baca volume. File lama tanpa baris registri tetap dibaca dari volume. Endpoint yang mengecek login dan akses cabang tidak berubah.

### Sinkron tertunda

Worker (siklus daemon yang ada) memproses `PENDING`: unggah, set `SYNCED`, hapus salinan lokal setelah unggah terverifikasi (ukuran sama). Gagal → `sync_attempts++`, mundur bertahap, `FAILED` setelah batas, terlihat di halaman admin/health.

### Migrasi file lama

Skrip `scripts/migrate-storage-to-drive.ts` (dry-run default, `--apply` untuk menjalankan) memindai `/app/storage/*`, mencocokkan ke laporan, mengunggah, mengisi registri. Dijalankan pengguna dari terminal container. Idempoten.

### PDF format Engineering (`pdf-lib`)

Ketiga PDF (awal, monitoring, final) memakai satu modul layout:
- Header: "PT Sumber Alfaria Trijaya Tbk", "Division : Property & Development", "Department : Building & Maintenance", logo SIAGA/Alfamart kanan atas, judul tengah sesuai jenis PDF, garis pemisah.
- Kotak metadata dua kolom: Lokasi, Kode Toko/DC, Cabang, Jenis Kejadian (gempa: magnitudo, kedalaman, sumber) | No. Laporan, Tanggal Kejadian (WIB), Status, Petugas.
- Tabel temuan/pemeriksaan (header gelap) dan catatan.
- Bukti foto grid 2 kolom, gambar tertanam (diambil lewat alur baca di atas), keterangan foto di bawah tiap gambar; foto gagal dibaca → kotak placeholder bertuliskan alasannya.
- PDF final: ringkasan estimasi, progres/milestone, dan kotak tanda tangan 3 tingkat: Dibuat oleh (BMS/BES/BBS) · Diperiksa oleh (BMC/BEC/BBC) · Disetujui (BnM Manajer), nama dan tanggal dari riwayat laporan.
- Footer: nomor halaman dan waktu cetak WIB.
- Saat case close, PDF final diunggah ke folder laporannya di Drive (registri kategori `final_pdf`).
- Sekaligus: redirect `/export/pdf` dibuat relatif (perbaikan tombol "Unduh PDF" di balik proxy).

## Bukan lingkup

Master Foto Existing (Before) dari folder STORE PHOTOS (pekerjaan room lain); avatar profil; berbagi file ke akun Google; mengubah alur bisnis laporan.

## Yang tidak boleh terjadi

- File dibuka publik atau diberi permission "anyone".
- Upload petugas gagal hanya karena Drive gangguan.
- Foto lama di volume tidak bisa dibuka setelah rilis.
- File dummy masuk folder actual, atau sebaliknya.
- Kredensial Google tertulis di repo, log, atau respons API.
- Salinan lokal dihapus sebelum unggahan Drive terverifikasi.

## Diserahkan ke builder

Batas ukuran cache, pola mundur bertahap, ukuran thumbnail, tata letak detail pdf-lib (ukuran font/kolom) mengikuti Engineering, logo yang tersedia di `public/`.

## Keputusan saya saat memeriksa dokumen (cek builder sendiri)

- **Registri pakai migration, bukan `CREATE TABLE` saat runtime**: database dummy tidak punya hak DDL dan aturan proyek menjalankan migration lewat runner.
- **Foto asli + bertanda air tetap dua file**: perilaku sekarang, PDF memakai yang bertanda air.
- **Tanpa env Drive, aplikasi tidak error**: Production belum terisi env saat rilis pertama; volume tetap jalan dan antrean menunggu.
