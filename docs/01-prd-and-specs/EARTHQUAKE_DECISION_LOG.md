# SPARTA SIAGA — Earthquake Decision Log

Log ini bersifat append-only untuk riwayat keputusan; status implementasi dan validasi dapat diperbarui dengan bukti serta tanggal. Aturan aktif hanya terdapat pada [Earthquake Business Rules](EARTHQUAKE_BUSINESS_RULES.md). Riwayat lama tidak menjadi aturan aktif hanya karena tercatat di sini.

## Status dan prosedur

Pisahkan tiga dimensi status:

| Dimensi | Nilai |
|---|---|
| Keputusan | PROPOSED / APPROVED / REJECTED / SUPERSEDED |
| Implementasi | NOT STARTED / IN PROGRESS / IMPLEMENTED / UNVERIFIED |
| Validasi | NOT RUN / PARTIAL / PASS / FAIL / UNVERIFIED |

APPROVED berarti aturan telah disetujui pemilik project sesuai kewenangan; tidak otomatis mengizinkan edit kode atau deployment. IMPLEMENTED harus mencantumkan commit atau bukti perubahan. PASS harus menyebut cakupan test, environment, tanggal, dan bukti; tidak berarti semua UAT lulus.

Urutan kerja:
1. Diskusikan perubahan, dasar bukti, dampak bisnis dan edge case. Catat sebagai PROPOSED hanya bila pengguna meminta pencatatan; jangan ubah Business Rules.
2. Setelah persetujuan eksplisit, catat keputusan, referensi persetujuan, tanggal berlaku (atau belum ditentukan), aturan yang diganti, dan perbarui Business Rules pada bagian terkait. Pertahankan keputusan lama sebagai riwayat/superseded bila memang diganti.
3. Jika implementasi diizinkan, sesuaikan kode/test yang relevan dengan aturan baru. Jangan mengubah scope lain. Catat versi kode dan hasil implementasi.
4. Jalankan pengujian yang diizinkan dan catat hasil aktual; pisahkan hasil lokal, integration test, UAT, dan rollout. Jangan klaim status yang belum terbukti.
5. Jika dokumen dan kode berbeda, laporkan discrepancy. Jangan menurunkan aturan bisnis dari kode hanya karena kode lebih baru.

## EQ-D-001 — Pendekatan V1 (historis)

- Tanggal: tahap awal, tanggal keputusan asli belum tersedia.
- Keputusan: V1 berbasis magnitudo, kedalaman, radius episenter untuk mengidentifikasi kandidat pemeriksaan.
- Dasar: kebutuhan analisis histori satu tahun dan parameter internal supervisor. PDF menyebut `Parameter Gempa V1.xlsx` sebagai referensi.
- Keterbatasan: jarak tidak menggambarkan intensitas guncangan di setiap toko.
- Status: HISTORIS; pendekatan V1 tetap dipertahankan sebagai bagian dari metode gabungan, bukan metode tunggal yang berdiri sendiri untuk semua toko.
- Bukti: PDF keputusan hlm. 2. File Excel asli belum tersedia di paket.

## EQ-D-002 — V1 + Official MMI (baseline berlaku)

- Tanggal keputusan: 6 November 2026 (revisi PDF).
- Status keputusan: APPROVED BASELINE berdasarkan dokumen keputusan yang telah disepakati pengguna.
- ID dokumentasi: EQ-BR-2026-11-06 (identitas dokumentasi usulan).
- Sebelumnya: V1 sebagai dasar penelusuran; belum mengandalkan intensitas lokasi dengan mekanisme keputusan gabungan ini.
- Sesudahnya: M < 4,0 monitoring saja; M ≥ 4,0 dinilai; MMI resmi ≥ 6,0 tanpa pembulatan; prioritas BMKG lalu USGS yang cocok dan mencakup titik; batas tunggu 10 menit sejak penerimaan data cukup; Rule A/B/C; toko di luar V1 dengan MMI memenuhi tetap masuk; notifikasi satu per cabang-event dan laporan satu per toko-event, pagination 10; late MMI tidak menerbitkan paket baru.
- Alasan: menyeimbangkan kebutuhan pemeriksaan dengan representasi intensitas dan ketersediaan data resmi, mengurangi penugasan yang tidak relevan, menjaga jejak keputusan dan mencegah duplikasi.
- Sumber: [PDF keputusan operasional](Laporan_Keputusan_Pemantauan_Gempa_SPARTA.pdf), halaman 1–2.
- Penerapan teknis: tersedia pada checkpoint dev `67de21d988f58b395812f7e9f2cb8559406ec8eb` berdasarkan pemeriksaan sebelumnya; kesesuaian seluruh jalur dan versi Production masih UNVERIFIED.
- Validasi: PARTIAL/UNVERIFIED untuk cakupan gempa menyeluruh; tidak ada hasil pengujian gempa baru dalam paket ini. Jangan gunakan hasil test ekosistem dummy sebagai bukti kelulusan UAT gempa.
- Tanggal deployment/berlaku di sistem live: belum terverifikasi.

## Register pertanyaan terbuka (bukan keputusan baru)

| ID | Pertanyaan | Status |
|---|---|---|
| EQ-Q-01 | Waktu finalisasi ketika kandidat V1 kosong namun official MMI belum tersedia/baru mencakup toko luar V1. Kelayakan MMI luar V1 tetap berlaku. | OPEN |
| EQ-Q-02 | Threshold numerik warna kuning/hijau Dashboard, dan pemisahan status kandidat pemeriksaan vs kerusakan terkonfirmasi. | OPEN |
| EQ-Q-03 | Bukti waktu ketersediaan dan cakupan MMI, perbandingan V1 vs gabungan, hasil verifikasi lapangan. | OPEN |
| EQ-Q-04 | Kesesuaian pagination, pemberitahuan per cabang, delivery, laporan, dan deduplikasi pada versi terbaru. | OPEN |
| EQ-Q-05 | Ketersediaan workbook mentah histori satu tahun dan kajian asli sebagai bahan evaluasi. | OPEN |

## Template keputusan berikutnya

Salin template ini menjadi entri baru apabila memang ada usulan/keputusan. Jangan mengisi data yang belum tersedia. Tidak ada perubahan parameter baru yang ditetapkan dalam paket ini.

```markdown
## EQ-D-XXX — [Judul keputusan]

- Tanggal pencatatan:
- Status keputusan: PROPOSED
- Aturan terdampak: [EQ-xx]
- Baseline/versi sebelum:
- Kondisi sebelumnya:
- Usulan/keputusan baru:
- Alasan dan bukti:
- Dampak pada kandidat toko, notifikasi, laporan, UI, dan risiko:
- Alternatif yang dipertimbangkan:
- Edge case / pertanyaan terbuka:
- Persetujuan: [belum / referensi eksplisit]
- Tanggal berlaku: [belum ditentukan]
- Baseline/versi aturan sesudah: [setelah disetujui]
- Status implementasi: NOT STARTED
- Commit/file terdampak:
- Status validasi: NOT RUN
- Test dan bukti:
- Status rollout: [belum / bukti lingkungan dan versi]
- Menggantikan keputusan: [ID jika relevan]
- Catatan tindak lanjut:
```
