# SPARTA SIAGA — Earthquake Monitoring Master Context

**Disusun:** 2 Desember 2026 | **Scope:** monitoring gempa saja

## 1. Cara memakai konteks ini

Ini adalah latar belakang dan peta pengetahuan yang relatif stabil, bukan tempat menyimpan threshold aktif. Untuk setiap task gempa, baca [Earthquake Business Rules](EARTHQUAKE_BUSINESS_RULES.md) dan [Earthquake Decision Log](EARTHQUAKE_DECISION_LOG.md). PDF keputusan 6 November 2026 disimpan [sebagai referensi historis](Laporan_Keputusan_Pemantauan_Gempa_SPARTA.pdf). Jangan menyalin tabel atau angka aktif ke seluruh dokumen lain. Master context project yang sudah ada tetap dipertahankan; cukup arahkan bagian gempa ke dokumen aturan aktif.

## 2. Tujuan project dan scope pembahasan

SPARTA SIAGA menghubungkan informasi gempa resmi dengan koordinat toko Alfamart agar kejadian dapat dipantau, toko yang membutuhkan pemeriksaan dapat dikenali, dan penugasan cabang dapat diterbitkan. Sistem tidak menyatakan kerusakan fisik hanya berdasarkan prediksi guncangan. Pemeriksaan lapangan diperlukan sebelum kesimpulan kondisi toko.

Fokus dokumen: monitoring gempa, penilaian toko, notifikasi, laporan pemeriksaan, indikator dashboard terkait gempa, dan evaluasi efektivitas metode. Ekosistem dummy, Portal, Google Drive, PDF laporan insiden, dan bencana non-gempa bukan scope pembahasan ini.

## 3. Riwayat dan alasan metode

- Tugas awal: analisis gempa selama satu tahun (sumber BMKG) untuk mencari kombinasi magnitudo, kedalaman dan jarak yang sesuai dengan kebutuhan operasional.
- Parameter V1 menyediakan radius penelusuran berdasarkan magnitudo dan kedalaman. Metode ini dapat dipakai ketika peta intensitas belum tersedia, tetapi jarak tidak langsung membuktikan besarnya guncangan pada toko tertentu.
- Official MMI melengkapi V1 dengan informasi intensitas pada koordinat toko. Toko dekat episenter belum tentu memenuhi ambang intensitas, dan toko di luar radius dapat memiliki intensitas yang memenuhi.
- Revisi keputusan 6 November 2026 menggabungkan V1 dengan official MMI, prioritas BMKG, cadangan USGS untuk kejadian sama, batas tunggu internal, dan satu paket notifikasi/laporan. Detail aktif ada di Business Rules.
- Dasar keputusan yang dicatat PDF: BMKG mengaitkan MMI VI dengan potensi kerusakan ringan. USGS menyebut kisaran ketersediaan ShakeMap 5–10 menit setelah laporan awal untuk gempa yang memperoleh ShakeMap; BMKG menyebut target rilis maksimal 15 menit di pusat dan 30 menit di UPT. Angka waktu provider ini adalah rujukan historis yang dikutip PDF, bukan jaminan real-time atau hasil verifikasi baru. Batas tunggu internal dibuat agar sistem tetap dapat mengambil keputusan saat peta belum lengkap.
- Pembatasan notifikasi bertujuan mengurangi kepanikan dan tugas yang tidak relevan. Notifikasi per cabang dan laporan per toko harus berasal dari hasil penilaian yang sama.

## 4. Istilah

| Istilah | Makna dalam pembahasan |
|---|---|
| Magnitudo | Besaran satu kejadian gempa |
| Kedalaman | Kedalaman sumber gempa |
| Episenter | Titik permukaan yang menjadi referensi jarak V1 |
| V1 | Parameter radius internal berbasis magnitudo/kedalaman |
| Official MMI | Intensitas guncangan resmi pada lokasi toko |
| ShakeMap | Produk peta guncangan resmi yang dapat digunakan untuk evaluasi titik toko jika cakupannya sesuai |
| Decision window | Batas menunggu data resmi yang cukup untuk keputusan |
| Fallback | Penilaian V1 ketika official MMI belum tersedia pada titik yang relevan sesuai aturan |
| Canonical event | Identitas konsisten untuk satu kejadian, termasuk pembaruan/korelasi provider |
| Late MMI | MMI yang diterima setelah keputusan penerbitan final |
| Kandidat pemeriksaan | Toko yang perlu diperiksa; belum berarti rusak |

## 5. Hubungan fungsi sistem

```mermaid
flowchart LR
  A[BMKG / USGS] --> B[Validasi dan korelasi event]
  B --> C[Monitoring Map / Event Bencana]
  B --> D[Penilaian toko sesuai Business Rules]
  E[Master koordinat toko] --> D
  F[Official ShakeMap] --> D
  D --> G[Keputusan pemeriksaan]
  G --> H[Notifikasi per cabang]
  G --> I[Laporan per toko]
  I --> J[Verifikasi fisik lapangan]
  J --> K[Konfirmasi dan penanganan sesuai workflow laporan]
```

Ini adalah gambaran konseptual, bukan bukti setiap integrasi aktif pada Production. Untuk flow keputusan lengkap, lihat Business Rules.

## 6. Referensi implementasi dan checkpoint terakhir

Repository: `buildingprocess25/Sparta_Siaga`; workspace pengguna `C:\buildingprocess25\sparta-siaga`; branch pengembangan `dev`. Checkpoint yang terakhir diperiksa pada 1 Desember 2026: `67de21d988f58b395812f7e9f2cb8559406ec8eb`. Baca versi terbaru secara read-only sebelum menyatakan kondisi terkini; checkpoint bukan bukti versi container yang sedang live.

| File/service | Peran/referensi pemeriksaan |
|---|---|
| `lib/earthquake-v1-parameters.ts` | Tabel V1 dan fungsi cakupan |
| `lib/earthquake-v1-mmi-service.ts` | Evaluasi dan workflow `executeEarthquakeV1MmiWorkflow()`; workflow state dan penerbitan |
| `lib/official-earthquake-mmi.ts` | Referensi pengambilan official MMI |
| `lib/earthquake-intensity-service.ts` | Referensi penyimpanan ShakeMap dan intensitas titik |
| `lib/disaster-service.ts` | Feed, validasi dan korelasi gempa |
| `lib/server-daemon.ts` | Siklus worker, freshness, pemrosesan pending |
| `lib/earthquake-db.ts` | Referensi persistensi kejadian |
| `lib/earthquake-report-service.ts` | Pembentukan laporan pemeriksaan |
| `lib/notification-service.ts` | Pencatatan notifikasi |
| UI Monitoring Map, Event Bencana, Dashboard, Detail Notifikasi | Periksa pemakaian hasil penilaian dan konsistensi informasi |

Jangan membuat algoritma paralel bila service existing dapat digunakan. Daftar file adalah referensi pemeriksaan; konfirmasi path dan perilaku pada checkout terbaru, terutama file yang tidak diperiksa dalam recap terakhir.

## 7. Progres yang diketahui

| Pekerjaan | Status dan dasar |
|---|---|
| Analisis histori gempa satu tahun | DONE menurut konfirmasi pengguna; dataset dan hasil akhir perlu dibaca dari dokumen kajian bila akan mengulang evaluasi |
| Parameter V1, MMI, batas tunggu, Rule A/B/C, notifikasi/laporan, late MMI | Keputusan operasional selesai, PDF revisi 6 November 2026 |
| Workflow V1 + MMI | DONE TECHNICAL pada checkpoint kode sebelumnya; belum berarti seluruh jalur lolos UAT |
| Pagination 10 toko di Detail Notifikasi | Keputusan selesai; implementasi perlu diverifikasi |
| Konsistensi indikator Dashboard | FINAL VALIDATION; batas kategori kuning/hijau belum terverifikasi |
| Validasi efektivitas terhadap kejadian aktual | FINAL VALIDATION; belum ada hasil baru pada paket ini |
| Validasi pengiriman dan laporan Production | FINAL VALIDATION; kondisi live tidak diperiksa |
| Data mentah JSON BMKG dalam Excel | UNVERIFIED sebagai deliverable terpisah, jangan disamakan dengan analisis yang selesai |

## 8. Evaluasi berikutnya (bukan revisi aturan)

Tujuan selanjutnya adalah mengukur efektivitas, bukan mengulang penentuan parameter tanpa alasan. Bandingkan V1 saja, official MMI saja, dan V1 + MMI menggunakan data yang sama.

- Definisikan periode, sumber, filter magnitudo/kedalaman dan cakupan katalog. Endpoint gempa terkini bukan otomatis histori lengkap setahun.
- Gunakan koordinat toko yang sah dan snapshot yang konsisten. Catat data hilang, duplikasi, kualitas koordinat, cakupan provider, dan waktu pengambilan.
- Ukur persentase event dengan MMI tersedia sebelum batas tunggu, distribusi waktu tersedianya MMI, dan cakupan kandidat V1.
- Hitung toko yang masuk V1 tetapi MMI di bawah ambang serta toko di luar V1 yang MMI-nya memenuhi; ukur hasil fallback secara terpisah.
- Bandingkan jumlah toko kandidat, laporan, serta notifikasi unik per cabang-event. Jangan menyamakan jumlah laporan dengan jumlah notifikasi.
- Bandingkan dengan hasil pemeriksaan fisik bila data lapangan tersedia. Tanpa label kondisi fisik, laporkan kesesuaian metode atau proxy, bukan akurasi kerusakan, sensitivitas, atau false positive kerusakan yang diklaim terukur.
- Pisahkan analisis retrospektif menggunakan ShakeMap final dari simulasi operasional berbasis waktu ketersediaan data. ShakeMap final saja tidak membuktikan data tersedia dalam deadline.
- Catat rekomendasi sebagai PROPOSED dalam Decision Log. Jangan langsung mengubah aturan aktif.

## 9. Sumber dan keterbatasan

Sumber utama yang disertakan: PDF keputusan revisi 6 November 2026, hlm. 1–2. PDF merujuk USGS ENS, BMKG target rilis ShakeMap, skala MMI/SIG BMKG, `Parameter Gempa V1.xlsx`, data gempa terbuka BMKG, dan `Ringkasan Manajemen Wilayah Guncangan SPARTA` (kajian satu tahun). File kajian/Excel asli dan sumber eksternal tersebut tidak disertakan karena belum tersedia pada paket ini; jangan mengarang isinya. Tidak dilakukan analisis data baru, verifikasi eksternal, UAT, maupun perubahan source code dalam penyusunan dokumentasi.
