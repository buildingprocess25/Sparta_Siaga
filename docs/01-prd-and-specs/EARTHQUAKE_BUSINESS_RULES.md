# SPARTA SIAGA — Earthquake Business Rules

| Metadata | Nilai |
|---|---|
| ID baseline dokumentasi | EQ-BR-2026-11-06 |
| Keputusan operasional | Revisi 6 November 2026 |
| Status aturan bisnis | APPROVED BASELINE (berdasarkan keputusan yang telah disepakati dalam PDF) |
| Status implementasi | V1 + MMI tersedia pada checkpoint dev `67de21d988f58b395812f7e9f2cb8559406ec8eb`; kesesuaian menyeluruh perlu verifikasi |
| Status validasi operasional | FINAL VALIDATION; bukan klaim lulus UAT/Production |
| Tanggal penyusunan dokumen Markdown | 2 Desember 2026 |
| Sumber utama | [Laporan Keputusan Pemantauan Gempa SPARTA](Laporan_Keputusan_Pemantauan_Gempa_SPARTA.pdf), halaman 1–2 |

> Ini adalah single source of truth dokumentasi aturan gempa aktif. ID baseline merupakan usulan identitas dokumentasi, bukan nomor revisi resmi dari atasan. Dokumen ini tidak mengubah keputusan operasional. Usulan perubahan dicatat di [Decision Log](EARTHQUAKE_DECISION_LOG.md), bukan langsung menjadi aturan aktif. Apabila ada pertentangan dengan sumber keputusan resmi, laporkan dan minta keputusan pemilik project; jangan menyelesaikan konflik dengan asumsi.

## 1. Tujuan dan cakupan

- Semua kejadian gempa resmi yang diterima dalam cakupan monitoring dicatat dan ditampilkan di Peta Monitoring dan Event Bencana.
- Sistem menentukan toko yang membutuhkan pemeriksaan, bukan memastikan kerusakan fisik hanya dari parameter gempa.
- Notifikasi dan laporan pemeriksaan diterbitkan bersama berdasarkan satu keputusan untuk kejadian yang sama.
- Cakupan keputusan PDF ini adalah penilaian **toko**. Perluasan aturan ke fasilitas atau bencana lain bukan bagian keputusan ini.

## 2. Aturan keputusan aktif

ID aturan di bawah adalah identitas dokumentasi untuk mempermudah review dan traceability, bukan perubahan business rule.

### EQ-01 — Magnitude gate (PDF hlm. 1)

- M < 4,0: monitoring saja; tidak ada notifikasi penugasan atau laporan pemeriksaan otomatis.
- M ≥ 4,0: lakukan penilaian V1 dan official MMI. Lolos magnitude gate tidak otomatis berarti laporan diterbitkan.
- Gunakan nilai magnitudo yang valid, tanpa membuat keputusan dari pembulatan tampilan.

### EQ-02 — Parameter V1 (PDF hlm. 2)

V1 menentukan rentang penelusuran dari episenter berdasarkan magnitudo dan kedalaman. Jarak toko menggunakan koordinat toko; bukan jarak ke pusat cabang.

| Magnitudo | Kedalaman tercakup | Radius V1 (inklusif) |
|---|---|---|
| 4,0 ≤ M < 5,0 | ≤ 30 km | 0–20 km |
| 5,0 ≤ M < 6,0 | ≤ 30 km | 0–50 km |
| 6,0 ≤ M < 7,0 | ≤ 40 km | 0–160 km |
| 7,0 ≤ M < 8,0 | ≤ 50 km | 0–200 km |
| M ≥ 8,0 | Semua kelompok kedalaman valid pada V1 | 0–250 km |

Kelompok kedalaman: 0–10; >10–20; >20–30; >30–40; >40–50; >50 km. Kedalaman 20,5 km termasuk >20–30 km. Kombinasi di luar cakupan (termasuk sel merah tabel asli) tidak memiliki rentang V1; jangan mengubahnya menjadi radius nol, default, atau ekstrapolasi. M < 4,0 tunduk pada EQ-01. Validasi input diperlukan sebelum memakai tabel.

### EQ-03 — Official MMI dan prioritas provider (PDF hlm. 1)

- Modified Mercalli Intensity (MMI) adalah intensitas guncangan pada lokasi, bukan magnitudo kejadian.
- Utamakan BMKG. USGS menjadi cadangan bila data merepresentasikan gempa yang sama dan mencakup titik toko yang dinilai.
- Gunakan official MMI pada koordinat toko yang tercakup peta resmi. Jangan mengganti MMI lokasi dengan magnitudo, intensitas maksimum wilayah, warna gambar, atau teks Dirasakan.
- MMI ≥ 6,0 memenuhi ambang pemeriksaan. MMI < 6,0 tidak memenuhi, termasuk apabila toko masuk V1. Bandingkan nilai asli tanpa pembulatan (5,8 tetap tidak memenuhi).
- Toko di luar V1 dapat memenuhi kriteria jika official MMI pada titiknya ≥ 6,0.
- MMI tidak tersedia dicatat sebagai unknown/null, bukan nol (representasi teknis untuk menjaga makna data).
- Informasi Dirasakan BMKG boleh disimpan sebagai konteks internal; bukan trigger tambahan penerbitan laporan.

### EQ-04 — Decision window (PDF hlm. 1)

- Tunggu paling lama 10 menit sejak pertama menerima data resmi yang cukup untuk menentukan rentang V1 dan jarak toko.
- Bukan sejak waktu gempa terjadi atau sejak update terakhir.
- Pembaruan parameter memakai waktu awal yang sama; timer tidak reset.
- Apabila MMI mencakup seluruh kandidat V1 lebih awal, keputusan dapat diterbitkan segera (EQ-05).
- Batas tunggu merupakan kebijakan internal SPARTA, bukan SLA publikasi provider.

### EQ-05 — Rule A: MMI lengkap (PDF hlm. 1)

Jika official MMI mencakup seluruh toko dalam rentang V1, nilai langsung seluruh toko yang tercakup peta resmi, termasuk toko di luar V1. Hanya toko dengan MMI ≥ 6,0 yang memenuhi. Apabila hasil penilaian tidak kosong, terbitkan notifikasi dan laporan saat itu juga. Bila hasil kosong, monitoring saja.

### EQ-06 — Rule B: MMI parsial (PDF hlm. 1)

Jika MMI baru mencakup sebagian toko kandidat V1, tunggu hingga cakupan lengkap atau deadline. Jika lengkap lebih awal, jalankan Rule A. Pada deadline, nilai masing-masing toko sebagai berikut:

| Kondisi | Keputusan |
|---|---|
| Official MMI tersedia (dalam/luar V1) dan ≥ 6,0 | Memenuhi melalui MMI |
| Official MMI tersedia (dalam/luar V1) dan < 6,0 | Tidak memenuhi; jangan override dengan V1 |
| MMI tidak tersedia, toko dalam rentang V1 | Memenuhi melalui fallback V1 |
| MMI tidak tersedia, toko di luar/tanpa rentang V1 | Tidak memenuhi |

### EQ-07 — Rule C: MMI tidak tersedia (PDF hlm. 1)

Jika tidak ada official MMI yang dapat dipakai sampai deadline, gunakan V1. Bila minimal satu toko masuk rentang V1, terbitkan notifikasi dan laporan. Bila tidak ada, cukup monitoring. Simpan dasar keputusan fallback V1; jangan menganggap MMI = 0.

### EQ-08 — Notifikasi dan laporan (PDF hlm. 2)

- Satu notifikasi per cabang untuk gempa yang sama, hanya bila ada toko yang memenuhi kriteria pada cabang tersebut.
- Daftar lengkap toko hasil penilaian tampil pada Detail Notifikasi dengan 10 toko per halaman, termasuk jumlah total.
- Satu laporan pemeriksaan per toko yang memenuhi kriteria untuk gempa yang sama.
- Laporan diterbitkan bersama notifikasi, bukan memakai keputusan dampak yang berbeda.
- Dasar penilaian tiap toko dicatat pada sistem.
- Jika hasil akhir kosong, tidak ada notifikasi penugasan dan laporan otomatis; kejadian tetap tampil.

Contoh: 100 toko memenuhi pada satu cabang → 1 notifikasi, 100 laporan, 10 halaman pada Detail Notifikasi (halaman pertama 1–10 dari 100).

### EQ-09 — Late MMI (PDF hlm. 2)

MMI yang datang setelah keputusan dicatat pada kejadian yang sama untuk monitoring internal, tanpa mengirim notifikasi baru atau membuat laporan baru. Hasil penugasan yang sudah diputuskan tidak dihitung ulang menjadi paket penerbitan baru. Detail koreksi manual atau pembatalan bukan bagian keputusan PDF ini.

## 3. Flowchart keputusan

```mermaid
flowchart TD
    A[Terima kejadian resmi] --> B[Catat dan tampilkan di monitoring]
    B --> C{M minimal 4?}
    C -- Tidak --> Z[Monitoring saja]
    C -- Ya --> D[Tentukan kandidat V1 dan waktu awal]
    D --> E{MMI mencakup semua kandidat V1?}
    E -- Ya --> F[Rule A: nilai semua toko tercakup dengan MMI]
    E -- Belum --> G{Deadline 10 menit?}
    G -- Belum --> H[Tunggu pembaruan tanpa reset timer]
    H --> E
    G -- Ya --> I{Ada MMI yang dapat digunakan?}
    I -- Ya --> J[Rule B: MMI untuk yang tercakup, V1 untuk sisanya]
    I -- Tidak --> K[Rule C: fallback V1]
    F --> L{Ada toko memenuhi?}
    J --> L
    K --> L
    L -- Tidak --> Z
    L -- Ya --> M[Satu notifikasi per cabang dan satu laporan per toko]
    M --> N[Late MMI hanya untuk monitoring internal]
```

Diagram merangkum skenario A/B/C yang disebut PDF. Kasus tanpa kandidat V1 memerlukan perlakuan eksplisit sesuai bagian 6; jangan menganggap himpunan kosong otomatis berarti Rule A telah lengkap ketika MMI belum ada.

## 4. Contoh referensi dan acceptance scenarios

Contoh asli PDF: M5,3, kedalaman 20,5 km → V1 50 km; data cukup diterima 10.03 WIB → deadline 10.13 WIB. Toko jarak 55 km dengan MMI 6,2 memenuhi; nilai 5,8 tidak memenuhi; toko jarak 25 km tanpa MMI dapat lolos melalui fallback pada deadline.

Tabel tambahan berikut adalah fixture ilustratif untuk pengujian, bukan data kejadian actual:

| Toko | Jarak | Official MMI pada deadline (parsial) | Hasil |
|---|---:|---:|---|
| A | 15 km | 5,8 | Tidak memenuhi |
| B | 25 km | unknown | Fallback V1 |
| C | 40 km | 6,0 | Official MMI |
| D | 55 km | 6,2 | Official MMI |
| E | 70 km | unknown | Tidak memenuhi |

Ekspektasi: laporan untuk B, C, D; notifikasi berdasarkan pengelompokan cabang mereka.

| Test ID | Kondisi | Ekspektasi |
|---|---|---|
| EQ-T01 | M3,9, MMI tinggi | Monitoring saja |
| EQ-T02 | M4,0; kedalaman 30 km; jarak 20 km; MMI tidak ada, deadline | Lolos fallback |
| EQ-T03 | M4,0; kedalaman 30,1 km | Tidak memiliki radius V1 |
| EQ-T04 | M5,3; MMI lengkap sebelum deadline | Rule A, keputusan segera |
| EQ-T05 | Dalam V1, MMI 5,8 | Tidak lolos |
| EQ-T06 | Dalam V1, MMI 6,0 | Lolos |
| EQ-T07 | Di luar V1, MMI 6,2 | Lolos |
| EQ-T08 | Cakupan parsial sebelum deadline | Menunggu |
| EQ-T09 | Cakupan parsial pada deadline | MMI untuk yang tercakup, fallback V1 lainnya |
| EQ-T10 | MMI tidak ada sebelum deadline | Menunggu |
| EQ-T11 | MMI tidak ada saat deadline, ada kandidat V1 | Fallback V1 |
| EQ-T12 | MMI tidak ada saat deadline, tak ada kandidat | Monitoring saja |
| EQ-T13 | Data awal 10.03, update 10.06 | Deadline tetap 10.13 |
| EQ-T14 | BMKG tersedia pada titik, USGS berbeda nilai | Utamakan BMKG |
| EQ-T15 | BMKG tidak mencakup titik, USGS cocok dan mencakup | Gunakan USGS |
| EQ-T16 | USGS untuk gempa berbeda | Tidak digunakan sebagai cadangan |
| EQ-T17 | 100 toko memenuhi pada satu cabang | 1 notifikasi, 100 laporan, 10 halaman |
| EQ-T18 | Late MMI setelah keputusan | Catat, tidak menerbitkan paket baru |
| EQ-T19 | Hasil akhir kosong | Monitoring saja |
| EQ-T20 | Retry/restart/update provider | Tidak menimbulkan paket ganda; implementasi perlu diuji |

Acceptance scenarios ini belum dijalankan dalam penyusunan dokumentasi.

## 5. Aturan teknis pendukung — bukan perubahan PDF

Checkpoint kode sebelumnya (dev `67de21d`, terakhir diperiksa 1 Desember 2026):

- `lib/earthquake-v1-parameters.ts` memuat tabel V1; `lib/earthquake-v1-mmi-service.ts` memuat evaluasi dan workflow V1 + MMI.
- `lib/server-daemon.ts` mengatur pemrosesan gempa resmi, freshness default alert baru 60 menit dan bounded backfill default 1440 menit (24 jam). Nilai ini merupakan default kode, bukan angka kebijakan yang ditetapkan PDF.
- Canonical event ID, korelasi provider, deduplikasi, workflow persisten, pending workflow, validasi input, transaksi/advisory lock, retry dan restart perlu dipertahankan serta diuji.
- Pending workflow seharusnya dapat diproses sesuai batasnya walaupun live feed mengalami gangguan; jangan membuat alert baru dari feed stale/unavailable tanpa aturan existing.
- Uji seluruh jalur penerbitan, bukan hanya fungsi evaluasi. Jangan mengklaim log notifikasi internal membuktikan delivery eksternal berhasil.
- Periksa source code terkini untuk konfigurasi runtime, perilaku penyimpanan, kesesuaian UI, dan test suite. Jangan mengubah angka teknis berdasarkan dokumen ini tanpa keputusan.

## 6. Hal yang belum diputuskan eksplisit / perlu verifikasi

| Item | Posisi |
|---|---|
| Tidak ada kandidat V1 tetapi official MMI mencakup toko di luar V1 | EQ-03 tetap berlaku untuk kelayakan toko dengan MMI ≥ 6,0. Waktu finalisasi ketika himpunan kandidat V1 kosong, khususnya saat MMI belum tersedia, perlu konfirmasi agar tidak terjadi finalisasi prematur. |
| Data awal tidak valid, koreksi event, atau provider bertentangan | Periksa guard existing dan catat gap; jangan menciptakan kebijakan baru. |
| Status warna Dashboard | Konsep sebelumnya: merah cabang terdampak/perlu pemeriksaan, kuning jarak menengah/perlu pemantauan, hijau jauh/tidak terindikasi; batas numerik kuning/hijau belum terkonfirmasi. Ini konteks kebutuhan UI, bukan parameter tambahan PDF. |
| Kerusakan fisik | Harus dikonfirmasi melalui pemeriksaan lapangan. |
| Efektivitas dan waktu ketersediaan ShakeMap | Memerlukan data pengamatan aktual; PDF bukan bukti tingkat keberhasilan 10 menit. |
| Pagination, delivery notifikasi dan UAT | Periksa implementasi terkini; keputusan bisnis jelas, validasi live belum dikonfirmasi. |

## 7. Perubahan aturan

Gunakan proses [Decision Log](EARTHQUAKE_DECISION_LOG.md). Jangan memperbarui angka atau algoritma aktif ketika perubahan baru sebatas diskusi. Setelah persetujuan eksplisit, revisi metadata dan aturan terdampak; catat perubahan, alasan, referensi, persetujuan, tanggal berlaku, status implementasi dan validasi. Implementasi kode, pengujian, serta rollout memerlukan izin sesuai scope dan dicatat terpisah.
