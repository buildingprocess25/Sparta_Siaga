# Layout Peta: Label Cabang dan Kartu Cabang — Design (singkat)

Tanggal: 3 Desember 2026. Sumber: `anti-slop/audit-002-2026-12-02-peta.md` temuan 1–6. Status: menunggu persetujuan.

## Maksud

Peta nasional terlalu penuh dan klik cabang membuka panel samping (satu langkah ekstra, pola berbeda dari gempa/banjir). Pengguna ingin: klik cabang langsung memunculkan kartu di peta dengan tombol "Fokus ke Cabang Ini", lalu cukup klik-klik turun ke cluster dan toko.

## Keputusan pengguna

1. **Label nasional pilihan B:** di zoom nasional cabang tampil sebagai titik; hanya cabang berstatus merah/kuning yang tetap berlabel. Label semua cabang muncul mulai zoom 6.
2. **Kartu cabang di peta** menggantikan panel kanan "Agregasi Cabang" (panel dihapus; panel kanan hanya untuk toko).
3. Isi kartu: nama cabang, status warna + teks (aturan sama dengan dashboard), angka kunci per mode, satu tombol "Fokus ke Cabang Ini".
4. **Satu detail aktif** dalam satu waktu.
5. Kartu gempa dan banjir memakai kerangka yang sama; isi kartu banjir tidak diubah.

## Pendekatan

| Pendekatan | Untung | Rugi | Status |
|---|---|---|---|
| Leaflet `Popup` di penanda cabang, kerangka kartu bersama | Sama dengan pola gempa/banjir yang sudah ada; Leaflet otomatis menutup popup lain | Lebar kartu dibatasi popup Leaflet | **Dipakai** |
| Kartu melayang buatan sendiri (posisi dihitung React) | Kontrol tata letak penuh | Kode lebih banyak, harus menangani pan/zoom sendiri | Ditolak |
| Panel samping dipertahankan tapi diringkas | Perubahan kecil | Bertentangan dengan permintaan pengguna | Ditolak |

## Rancangan

- **Status cabang** dihitung dari `GET /api/earthquakes/[id]/assessment` untuk gempa yang sedang difokuskan (atau gempa terkini) dengan `deriveQuakeCardStatus(..., branch)` dari `lib/earthquake-dashboard-status.ts`. Warna penanda berbasis radius (`dangerCount`/`warningCount`) tidak lagi menentukan merah/kuning.
- **Penanda cabang (zoom ≤ 7):** zoom ≤ 5 titik bulat kecil berwarna token `incident-*`/netral; cabang merah/kuning tetap tampil sebagai pil berlabel. Zoom 6–7 semua cabang berlabel. Tooltip saat kursor: nama + jumlah toko.
- **Kartu cabang** (`components/map/branch-map-card.tsx`) dirender dalam `Popup` penanda:
  - Mode Kejadian: status (teks + warna), Total toko, Prioritas pantau, Perlu perhatian.
  - Layer Tiket AHO: Total toko, Toko bertiket AHO (persen), Total tiket aktif.
  - Mode Toko standar: Total toko.
  - Tombol primary "Fokus ke Cabang Ini" → zoom ke batas toko cabang memakai `getClusterZoomTarget` + `ClusterZoomController` dari fase 1 (agregasi cabang menyimpan batas lat/lng tokonya).
- **Kerangka kartu bersama** (`components/map/map-card-frame.tsx`): header (ikon jenis + judul + tutup), blok nilai utama, metadata 2 kolom, satu tombol primary navy. Dipakai kartu cabang, gempa, dan banjir. Kartu banjir: tombol "Lihat Lokasi di Peta" menjadi primary navy, isi lain tetap. Kartu gempa: paragraf penjelasan V1 diganti baris "Apa itu V1?" yang bisa dibuka.
- **Satu detail aktif:** membuka popup cabang/gempa/banjir menutup panel toko (`onCloseDetail`); memilih toko menutup popup yang terbuka (`map.closePopup()`).
- **Dihapus:** cabang `if (branch)` di `location-detail-panel.tsx`, state `selectedBranch` di `monitoring/page.tsx` beserta propnya.

## Bukan lingkup

Header mode Kejadian yang padat (audit-002 No. 7), lingkaran radius gempa di zoom nasional (No. 10), AHO "Memuat…" tanpa batas waktu (No. 9), perubahan isi kartu banjir.

## Yang tidak boleh terjadi

- Peta menampilkan merah untuk cabang yang tidak punya toko lolos penilaian.
- Warna tanpa teks status.
- Dua detail (popup + panel) terbuka bersamaan.
- Informasi panel "Agregasi Cabang" yang hilang tanpa pindah ke kartu.

## Diserahkan ke builder

Ukuran titik dan pil, lebar maksimum popup, ikon per jenis kartu, cara aggregasi menyimpan batas lat/lng.
