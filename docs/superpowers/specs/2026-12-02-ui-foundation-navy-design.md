# Fondasi UI SIAGA (Navy) dan Perbaikan Peta — Design

Tanggal: 2 Desember 2026. Status: menunggu persetujuan pengguna.

## 1. Tujuan dan alasan

Secara fungsi SIAGA sudah berjalan, tetapi tampilannya belum optimal dan belum selaras dengan ekosistem SPARTA. Pengguna ingin:

- Peta Monitoring lebih efisien: klik cluster langsung memperbesar peta, dan panel toko menampilkan isi yang sama di tampilan biasa maupun layar penuh.
- Seluruh UI memakai komponen shadcn/ui dengan pola, ukuran, dan aturan "Corporate Compact" dari SPARTA Maintenance.
- Warna tetap identitas navy SIAGA (keputusan pengguna 2 Des 2026, sejalan dengan `design.md` v2).

Pekerjaan ini terbagi menjadi beberapa project. Dokumen ini hanya mencakup **fase 1**. Dashboard per role dan tampilan mobile dibahas terpisah setelah fase 1.

## 2. Pendekatan

| Pendekatan | Untung | Rugi | Status |
|---|---|---|---|
| Token dulu, lalu bersihkan bertahap per area | Tiap tahap bisa dirilis dan diuji sendiri, risiko kecil di Production | Selama transisi sebagian halaman sudah rapi, sebagian belum | **Dipilih pengguna** |
| Rombak per halaman sekaligus | Hasil akhir paling bersih | Perubahan besar, alur verifikasi/estimasi/approval mudah rusak, butuh uji penuh padahal dummy belum siap | Ditolak |
| Hanya token | Paling cepat | Sekitar 1.300 warna hardcoded tetap ada, keluhan pengguna tidak selesai | Dicoret |

## 3. Kondisi sekarang (hasil penelusuran kode)

- `app/globals.css`: token `--primary`, `--sidebar`, dan lainnya masih nilai bawaan shadcn (abu/hitam). Semua `bg-primary` tampil hitam, termasuk kontrol peta (`components/map/map-controls.tsx`).
- Warna navy ditulis langsung di komponen, misalnya `components/layout/incident-app-shell.tsx`: sidebar `#123B6D`, aktif `#1D5AA6`, kuning `#F6C800`, merah `#D9272E`, latar `#EAF2FB` / `#f5f7fa`. Ada sekitar 1.300 pemakaian warna hardcoded (`#hex`, `bg-slate-*`, `bg-blue-*`, dst.) di `app/` dan `components/`.
- Font Inter (`app/layout.tsx`), belum Geist.
- `components.json`: style `base-mira` (Base UI), `iconLibrary: hugeicons`, padahal kode memakai lucide-react.
- Komponen shadcn terpasang (20): alert-dialog, badge, button, card, collapsible, combobox, dialog, drawer, dropdown-menu, input-group, input, popover, progress, scroll-area, select, separator, sheet, tabs, textarea, tooltip.
- Tema gelap ada (toggle pengguna, disimpan di `localStorage` `sparta_theme`, class `.dark`).
- **Bug panel toko:** memilih toko mengisi `selectedStore` di layout, sehingga dua panel terbuka bersamaan: `StoreDetailSheet` (layout, cuaca, tanpa AHO) dan `LocationDetailPanel` (halaman peta, V1 + PIC + AHO). Di tampilan biasa sheet cuaca menutupi panel AHO. Di layar penuh hanya elemen peta yang fullscreen, jadi sheet cuaca tidak terlihat dan panel AHO muncul.
- **Klik cluster:** `onSelectCluster` hanya membuka ringkasan di panel kanan, perlu tekan "Perbesar Cluster Ini ke Toko Individual".

## 4. Lingkup fase 1

### 4.1 Perbaikan peta

1. **Satu panel detail toko.** Di halaman Peta Monitoring hanya `LocationDetailPanel` yang tampil, isinya sama di tampilan biasa dan layar penuh. Bagian prakiraan cuaca dari `StoreDetailSheet` dipindah menjadi satu section di `LocationDetailPanel` supaya tidak ada informasi yang hilang. Urutan section: status/kedekatan gempa (mode Kejadian), cabang + koordinat, Tiket AHO, Penanggung Jawab, cuaca.
2. **Klik cluster langsung memperbesar.** Klik cluster toko memperbesar peta ke batas titik di dalam cluster (atau zoom bertingkat di pusat cluster bila batas tidak tersedia). Panel ringkasan cluster tidak dibuka lagi. Pada layer AHO, informasi agregat (jumlah toko bertiket, persentase) tetap tersedia di tooltip cluster. Marker cabang (mis. "LAMPUNG 28 Toko") tidak berubah perilakunya.

### 4.2 Fondasi token

Token di `globals.css` diisi palet SIAGA:

| Token | Light | Catatan |
|---|---|---|
| `--primary`, `--ring` | `#1D5AA6` | Biru aktif SIAGA |
| hover / active primary | turunan lebih gelap dari `#1D5AA6` | Ditentukan builder, dicatat di `design.md` |
| `--sidebar` | `#123B6D` | Navy sidebar |
| `--sidebar-primary` (item aktif) | `#1D5AA6` | |
| `--background` | `#f5f7fa` | |
| `--card` | `#ffffff` | |
| `--muted` / `--accent` | `#EAF2FB` | Latar sekunder kebiruan |
| `--destructive` | merah aksi hapus/batal | Dipisah dari merah indikator bencana |
| aksen merek | `#F6C800` | Hanya aksen kecil (logo, badge tertentu), bukan latar luas |

Token domain baru agar tidak hardcoded: `--incident-red`, `--incident-amber`, `--incident-green` (merah/kuning/hijau gempa), dan token status badge (Disetujui, Ditolak, Revisi, Diajukan) mengikuti nilai di spesifikasi Maintenance karena warnanya semantik, bukan merek.

Tema gelap ikut didefinisikan dari keluarga navy yang sama. **Keputusan saya:** latar sekitar `#0f1b2d`, card `#16233a`, primary versi lebih terang dari `#1D5AA6` agar kontras cukup. Nilai final dicek dengan contrast checker antislop-human (minimal AA).

### 4.3 Tipografi

- Geist untuk semua teks, Geist Mono untuk nomor laporan, kode toko, koordinat, dan data teknis, lewat `next/font/google`.
- Skala dari spesifikasi Maintenance: Display 24px/600, Headline 18px/600, Title 15px/500, Body 14px/400, Label 12px/500. Tidak ada teks di atas 24px.

### 4.4 Konfigurasi shadcn

- `components.json`: `iconLibrary` diganti `lucide`. **Keputusan saya:** style tetap `base-mira` (Base UI). Mengganti ke `radix-vega` akan membuat komponen baru memakai primitive yang berbeda dari 20 komponen yang sudah ada. Tampilan disamakan dengan Maintenance lewat token dan ukuran, bukan ganti primitive.
- Komponen ditambah saat area yang membutuhkannya dikerjakan. Fase 1 menambah `toggle-group` (kontrol segmen peta: layer, periode, basemap) dan `skeleton`.

### 4.5 Kontrol peta

Panel Kontrol Peta memakai token baru dan `toggle-group`. Tombol aktif berwarna primary navy, bukan hitam. "Zona Krisis" dan "Radar Cuaca" menjadi toggle dengan status jelas (warna + teks). Legenda dan marker bencana tidak diubah semantiknya.

### 4.6 Audit menyeluruh

Mode antislop `after`. Setelah token dan font terpasang, audit seluruh project ditulis ke `anti-slop/audit-001-2026-12-02.md`: temuan bernomor, tiap temuan menyebut aturan antislop (R-XX), file, alasan satu baris, dan prioritas. Acuan audit: `design.md` SIAGA, spesifikasi Maintenance yang ditempel pengguna, dan skill antislop (ui, human, layoutmobile, copywriting). Pengguna memilih nomor yang diperbaiki. Pembersihan warna hardcoded per area dikerjakan dari hasil audit ini, bukan di fase 1.

## 5. Bukan lingkup fase 1

- Dashboard per role (dibahas setelah fase 1).
- Redesign tampilan mobile (dibahas setelah fase 1).
- Pembersihan seluruh warna hardcoded di luar peta dan shell.
- Perubahan logika bisnis, alur laporan, aturan V1/MMI, notifikasi.

## 6. Yang tidak boleh terjadi

- Alur verifikasi, estimasi, approval, atau penutupan laporan berubah perilaku.
- Arti warna merah/kuning/hijau gempa berubah, atau merah aksi hapus tertukar dengan merah peringatan.
- Identitas navy SIAGA tergantikan biru Maintenance (`#0069a7` dan turunannya tidak dipakai).
- Informasi yang sekarang ada di panel toko (cuaca, AHO, PIC) hilang.
- Tema gelap atau basemap Dark/Light/OSM menjadi tidak terbaca.

## 7. Batasan kerja

- Kerja di branch `dev`. Tidak membuat branch SIAGA baru. Tidak memakai `git add .` (ada dokumen paralel pengguna).
- Merge ke `main` langsung deploy ke Production. Sebelum merge jalankan `pnpm typecheck`, `scripts/test-web-worker-separation.ts`, `scripts/test-production-packaging-clean.ts`, `migrate-production.mjs --validate-only`.
- Pemeriksaan visual di dev server lokal: tampilan biasa dan layar penuh peta, tema terang dan gelap, lebar desktop, tablet, dan HP.
- `design.md` diperbarui dengan nilai token final (bagian 3 "Token yang wajib ada").

## 8. Diserahkan ke builder

- Nilai hover/active turunan primary dan nilai final tema gelap (dengan cek kontras).
- Cara zoom cluster (fit bounds vs zoom bertingkat) sesuai data cluster yang tersedia di `map-inner.tsx`.

## 9. Keputusan yang saya ambil saat memeriksa dokumen

- **`StoreDetailSheet` dilepas dari layout.** Semua jalur pemilihan toko (`handleSelectStore`, `handleFlyToLocation` dari notifikasi/pencarian) sudah mengarah ke `/monitoring`, jadi sheet layout hanya pernah tampil menumpuk di atas `LocationDetailPanel`. Bagian cuacanya dipindah ke `LocationDetailPanel`, lalu render `StoreDetailSheet` di `app/(siaga)/layout.tsx` dihapus. File komponennya dihapus bila tidak dipakai lagi.
- **Style shadcn tetap `base-mira`**, lihat 4.4.
- **Nilai tema gelap** awal sesuai 4.2, final setelah cek kontras.
