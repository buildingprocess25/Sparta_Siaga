# Fondasi UI Navy SIAGA dan Perbaikan Peta — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Peta Monitoring memakai satu panel toko dan klik cluster langsung memperbesar, lalu seluruh UI mendapat fondasi token navy SIAGA, Geist, konfigurasi shadcn yang benar, kontrol peta berwarna SIAGA, dan audit antislop sebagai daftar kerja berikutnya.

**Architecture:** Perbaikan peta dikerjakan di komponen peta yang ada (`map-inner.tsx`, `location-detail-panel.tsx`, `monitoring/page.tsx`, layout). Warna dipusatkan di token CSS `app/globals.css` (light + `.dark`), lalu shell dan kontrol peta dipindah dari hex hardcoded ke token. Audit ditulis ke `anti-slop/` untuk dipilih pengguna.

**Tech Stack:** Next.js 16, Tailwind CSS v4 (`@theme inline`), shadcn/ui style `base-mira` (Base UI), lucide-react, react-leaflet 5, `node:test` dijalankan dengan `npx tsx --test`.

**Spec:** `docs/superpowers/specs/2026-12-02-ui-foundation-navy-design.md`

## Global Constraints

- Warna merek SIAGA: primary `#1D5AA6`, sidebar `#123B6D`, aksen `#F6C800` (hanya aksen kecil), merah merek `#D9272E`, latar `#f5f7fa`, muted/accent `#EAF2FB`, card `#ffffff`.
- `#0069a7`, `#005a8f`, `#004b77`, `#00375c` (biru Maintenance) tidak boleh muncul di kode SIAGA.
- Badge status: Disetujui `#d1fae5`/`#065f46`, Ditolak `#fee2e2`/`#991b1b`, Revisi `#fef3c7`/`#92400e`, Diajukan `#dbeafe`/`#1e40af`. Selalu warna + teks.
- Tipografi: Geist semua teks, Geist Mono untuk kode/nomor/koordinat. Display 24px/600, Headline 18px/600, Title 15px/500, Body 14px/400, Label 12px/500. Tidak ada teks > 24px, letter spacing tidak lebih rapat dari -0.04em.
- Tema gelap tetap didukung (`.dark`, toggle `sparta_theme`). Kontras minimal WCAG AA.
- Arti merah/kuning/hijau gempa tidak berubah. Merah aksi hapus (`--destructive`) terpisah dari merah indikator bencana.
- Semua animasi mematuhi `prefers-reduced-motion`.
- Kerja di branch `dev`. Tidak membuat branch baru. `git add` hanya file yang disebut, tidak pernah `git add .`.
- Logika bisnis, alur laporan, V1/MMI, dan notifikasi tidak diubah.

## Review Focus

1. **Cluster berisi toko dengan koordinat identik** (satu titik, banyak toko): klik harus tetap memperbesar ke titik itu, bukan error `fitBounds` dengan batas nol. → Task 1, test `center fallback`.
2. **Memilih toko dari notifikasi/pencarian** (`handleFlyToLocation`) setelah `StoreDetailSheet` dihapus: harus tetap membuka panel peta toko itu. → Task 2, cek manual langkah 6.
3. **API cuaca gagal atau lambat** di panel: panel AHO/PIC tetap tampil, bagian cuaca menampilkan status gagal tanpa memblokir. → Task 2, test sumber `StoreWeatherSection` punya cabang error.
4. **Tema gelap di atas basemap Light/OSM**: kontrol peta dan panel tetap terbaca. → Task 3 cek kontras, Task 5 cek manual.
5. **Panel di HP (bottom sheet)** setelah penyatuan: tidak ada sheet kedua yang menumpuk, tombol tutup terjangkau (≥ 44px target). → Task 2, cek manual lebar 375px.

---

### Task 1: Klik cluster langsung memperbesar peta

**Files:**
- Create: `lib/map/cluster-zoom.ts`
- Create: `tests/map-cluster-zoom.test.ts`
- Modify: `components/map/map-inner.tsx` (cluster standar sekitar baris 1038–1066, cluster AHO sekitar baris 1188–1210, props `onSelectCluster`/`selectedCluster` baris 52–54 dan 398–400)
- Modify: `components/map/map-view.tsx` (prop `selectedCluster` baris 35 dan `onSelectCluster`)
- Modify: `app/(siaga)/monitoring/page.tsx` (state `selectedCluster` baris 145, handler baris 757–766, kondisi panel baris 794 dan 813)
- Modify: `components/map/location-detail-panel.tsx` (hapus view ringkasan cluster baris ~403–530 dan prop `cluster`)

**Interfaces:**
- Produces: `getClusterZoomTarget(points: ReadonlyArray<{ latitude: number; longitude: number }>, currentZoom: number): ClusterZoomTarget`
- Produces: `type ClusterZoomTarget = { kind: "bounds"; bounds: [[number, number], [number, number]] } | { kind: "center"; lat: number; lng: number; zoom: number }`
- Produces: komponen internal `ClusterZoomController({ target }: { target: ClusterZoomTarget | null })` di `map-inner.tsx`, dirender di dalam `MapContainer`, memakai `useMap()`; `bounds` → `map.fitBounds(bounds, { padding: [48, 48], maxZoom: 16 })`, `center` → `map.flyTo([lat, lng], zoom)`. Animasi dimatikan bila `prefers-reduced-motion: reduce`.

- [ ] **Step 1: Tulis test gagal** di `tests/map-cluster-zoom.test.ts`:
  - `bounds for spread stores`: titik `(-2.85, 104.33)` dan `(-2.95, 104.40)`, zoom 10 → `{ kind: "bounds", bounds: [[-2.95, 104.33], [-2.85, 104.40]] }`.
  - `center fallback`: tiga titik identik `(-5.2455, 104.4688)`, zoom 10 → `{ kind: "center", lat: -5.2455, lng: 104.4688, zoom: 13 }`.
  - `center zoom capped`: satu titik, zoom 17 → `zoom: 18`.
  - `empty input throws`: `[]` → `assert.throws`.
- [ ] **Step 2: Jalankan** `npx tsx --test tests/map-cluster-zoom.test.ts` → FAIL (modul tidak ada).
- [ ] **Step 3: Implementasi `getClusterZoomTarget`** di `lib/map/cluster-zoom.ts`. Batas = min/max lat-lng. Bila selisih lat dan lng keduanya < `1e-6`, kembalikan `center` dengan `zoom = Math.min(currentZoom + 3, 18)`, minimal 13.
- [ ] **Step 4: Jalankan test** → PASS.
- [ ] **Step 5: Sambungkan ke peta.** Di kedua handler klik cluster di `map-inner.tsx`, ganti `onSelectCluster?.(...)` dengan `setClusterZoomTarget(getClusterZoomTarget(cluster.stores, currentZoom))`. Tooltip cluster standar menjadi `Cluster: {n} Toko • Klik untuk memperbesar`. Tooltip cluster AHO mempertahankan label agregat dan persentase, akhiran diganti `• Klik untuk memperbesar`. Hapus prop `onSelectCluster`/`selectedCluster` dari `MapInner`, `MapView`, dan halaman; hapus state `selectedCluster`, view ringkasan cluster di `LocationDetailPanel`, dan prop `cluster`-nya. Highlight cluster terpilih (`isClusterSelected`) ikut dihapus.
- [ ] **Step 6: Verifikasi** `pnpm typecheck` → 0 error.
- [ ] **Step 7: Commit**

```bash
git add lib/map/cluster-zoom.ts tests/map-cluster-zoom.test.ts components/map/map-inner.tsx components/map/map-view.tsx components/map/location-detail-panel.tsx "app/(siaga)/monitoring/page.tsx"
git commit -m "feat(map): zoom into a store cluster on click instead of opening a summary"
```

### Task 2: Satu panel detail toko (AHO, PIC, dan cuaca di semua mode)

**Files:**
- Create: `components/map/store-weather-section.tsx`
- Create: `tests/map-detail-panel-unification.test.ts`
- Modify: `components/map/location-detail-panel.tsx` (tambahkan section cuaca setelah Penanggung Jawab, baris ~728)
- Modify: `app/(siaga)/layout.tsx` (hapus import baris 22 dan render `StoreDetailSheet` baris 1046–1051)
- Delete: `components/store/store-detail-sheet.tsx` bila tidak ada referensi lain (`git grep StoreDetailSheet` kosong)

**Interfaces:**
- Consumes: Task 1 (panel tanpa prop `cluster`).
- Produces: `StoreWeatherSection({ latitude, longitude }: { latitude: number; longitude: number }): JSX.Element` — memindahkan pengambilan dan tampilan "Prakiraan Cuaca (Open-Meteo)" dari `store-detail-sheet.tsx` (kondisi sekarang, prakiraan 7 hari). Punya tiga keadaan: memuat (pakai `Skeleton` dari Task 5 bila sudah ada, kalau belum `Loader2`), gagal (teks "Data cuaca belum bisa dimuat" + tombol coba lagi), dan data.

- [ ] **Step 1: Tulis test gagal** (pemeriksaan sumber, pola yang sama dengan test repo lain) di `tests/map-detail-panel-unification.test.ts`:
  - `layout no longer renders StoreDetailSheet`: isi `app/(siaga)/layout.tsx` tidak mengandung `StoreDetailSheet`.
  - `panel renders weather for stores`: `location-detail-panel.tsx` mengimpor dan merender `StoreWeatherSection`.
  - `panel keeps AHO and PIC`: panel masih mengandung `Tiket AHO Aktif` dan `Penanggung Jawab Toko`.
  - `weather section handles failure`: `store-weather-section.tsx` mengandung `Data cuaca belum bisa dimuat`.
- [ ] **Step 2: Jalankan** `npx tsx --test tests/map-detail-panel-unification.test.ts` → FAIL.
- [ ] **Step 3: Implementasi** `StoreWeatherSection`, sisipkan di `LocationDetailPanel` untuk lokasi non-fasilitas dengan `latitude/longitude` toko, hapus `StoreDetailSheet` dari layout dan file komponennya.
- [ ] **Step 4: Jalankan test** → PASS, lalu `pnpm typecheck` → 0 error.
- [ ] **Step 5: Cek manual** di dev server (`pnpm dev`, Peta Monitoring, mode Toko dan mode Kejadian): klik toko di tampilan biasa → panel kanan berisi AHO, PIC, dan cuaca; masuk layar penuh → isi sama; tidak ada sheet kedua.
- [ ] **Step 6: Cek jalur lain**: buka toko dari Notification Center (lokasi) dan dari pencarian toko di header → Peta Monitoring terbuka dengan panel toko tersebut. Lebar 375px: panel tampil sebagai bottom sheet tunggal.
- [ ] **Step 7: Commit**

```bash
git add components/map/store-weather-section.tsx components/map/location-detail-panel.tsx "app/(siaga)/layout.tsx" tests/map-detail-panel-unification.test.ts components/store/store-detail-sheet.tsx
git commit -m "fix(map): show one store panel with AHO, PIC and weather in every view"
```

### Task 3: Token navy SIAGA, tema gelap, dan Geist

**Files:**
- Modify: `app/globals.css` (`@theme inline` baris 7–66, `:root` baris 67–87, `.dark` baris 88+)
- Modify: `app/layout.tsx` (ganti `Inter` dengan `Geist` dan `Geist_Mono`)
- Modify: `components.json` (`iconLibrary: "lucide"`)
- Modify: `design.md` (bagian 3 tabel token: isi nilai final)
- Create: `tests/ui-theme-tokens.test.ts`

**Interfaces:**
- Produces (dipakai Task 4, 5, dan audit): token CSS `--primary`, `--primary-hover`, `--primary-active`, `--sidebar`, `--sidebar-primary`, `--sidebar-foreground`, `--background`, `--card`, `--muted`, `--accent`, `--destructive`, `--brand-yellow`, `--brand-red`, `--incident-red`, `--incident-amber`, `--incident-green`, `--status-approved-bg/-fg`, `--status-rejected-bg/-fg`, `--status-revision-bg/-fg`, `--status-submitted-bg/-fg`, semua juga dipetakan di `@theme inline` sebagai `--color-*` agar tersedia sebagai kelas Tailwind (`bg-primary-hover`, `text-incident-red`, `bg-status-approved-bg`, dst.).
- Produces: variabel font `--font-sans` (Geist) dan `--font-geist-mono` (Geist Mono).

- [ ] **Step 1: Tulis test gagal** `tests/ui-theme-tokens.test.ts` membaca `app/globals.css`:
  - `light tokens`: `:root` berisi `--primary: #1D5AA6`, `--sidebar: #123B6D`, `--background: #f5f7fa`, `--accent: #EAF2FB`, `--brand-yellow: #F6C800`.
  - `dark block defines every light token`: setiap nama token di `:root` juga ada di `.dark`.
  - `domain tokens mapped`: `@theme inline` berisi `--color-incident-red`, `--color-incident-amber`, `--color-incident-green`, dan empat pasangan `--color-status-*`.
  - `no Maintenance blue`: tidak ada `#0069a7`, `#005a8f`, `#004b77`, `#00375c` (case-insensitive) di `app/` dan `components/`.
  - `geist fonts`: `app/layout.tsx` mengimpor `Geist` dan `Geist_Mono`, tidak mengimpor `Inter`.
  - `lucide icon library`: `components.json` `iconLibrary === "lucide"`.
- [ ] **Step 2: Jalankan** `npx tsx --test tests/ui-theme-tokens.test.ts` → FAIL.
- [ ] **Step 3: Isi token.** Nilai light sesuai Global Constraints; `--primary-hover`/`--primary-active` turunan lebih gelap dari `#1D5AA6`; `--ring` = primary; `--destructive` merah aksi (bukan `--incident-red`). Dark awal: background `#0f1b2d`, card `#16233a`, primary versi lebih terang dari `#1D5AA6`. Ganti font di `app/layout.tsx`, perbarui `components.json`. Tambahkan skala tipografi di `@theme inline` sebagai `--text-display` (1.5rem, lh 1.25, ls -0.02em, 600), `--text-headline` (1.125rem, 1.4, -0.01em, 600), `--text-title` (0.9375rem, 1.5, 500), `--text-body` (0.875rem, 1.6, 400), `--text-label` (0.75rem, 1.4, 0.01em, 500) agar tersedia sebagai `text-display` dst.; tambahkan assertion `type scale tokens` untuk kelima nama itu di test Step 1.
- [ ] **Step 4: Cek kontras** pasangan foreground/background, primary-foreground/primary, muted-foreground/background, sidebar-foreground/sidebar, dan teks badge status, untuk light dan dark, dengan contrast checker di `.claude/skills/antislop-human/` → semua ≥ 4.5:1 untuk teks normal. Sesuaikan nilai dark bila gagal.
- [ ] **Step 5: Jalankan test** → PASS; `pnpm typecheck` → 0 error.
- [ ] **Step 6: Perbarui `design.md`** bagian 3 dengan nilai token final light dan dark.
- [ ] **Step 7: Commit**

```bash
git add app/globals.css app/layout.tsx components.json design.md tests/ui-theme-tokens.test.ts
git commit -m "feat(ui): define SIAGA navy theme tokens, dark theme and Geist fonts"
```

### Task 4: Shell (sidebar dan header) memakai token

**Files:**
- Modify: `components/layout/incident-app-shell.tsx` (hex di baris 319, 348, 377, 391, 396, 401, 407, 438, 475, 480, 562, 565, 624, 667, 705, 728, 742, 756, 773, 788, 847)
- Modify: `tests/ui-theme-tokens.test.ts` (tambah satu test)

**Interfaces:**
- Consumes: token Task 3 (`bg-sidebar`, `bg-sidebar-primary`, `text-brand-yellow`, `bg-brand-red`, `bg-accent`, `bg-background`).

- [ ] **Step 1: Tambah test gagal** `shell has no hardcoded hex`: `incident-app-shell.tsx` tidak mengandung pola `#[0-9a-fA-F]{6}`.
- [ ] **Step 2: Jalankan** → FAIL.
- [ ] **Step 3: Ganti setiap hex dengan kelas token** yang sesuai (`#123B6D`→sidebar, `#1D5AA6`→sidebar-primary/primary, `#F6C800`→brand-yellow, `#D9272E`→brand-red, `#EAF2FB`→accent, `#f5f7fa`→background). Aksen garis kiri item aktif tidak boleh lebih tebal dari 1px.
- [ ] **Step 4: Jalankan test** → PASS; `pnpm typecheck` → 0 error.
- [ ] **Step 5: Cek manual** Dashboard di light dan dark: sidebar navy, item aktif biru SIAGA, badge "18" merah dengan teks terbaca.
- [ ] **Step 6: Commit**

```bash
git add components/layout/incident-app-shell.tsx tests/ui-theme-tokens.test.ts
git commit -m "refactor(ui): drive the app shell from SIAGA theme tokens"
```

### Task 5: Kontrol peta dengan toggle-group dan warna SIAGA

**Files:**
- Create (via CLI): `components/ui/toggle-group.tsx`, `components/ui/toggle.tsx`, `components/ui/skeleton.tsx` — `pnpm exec shadcn add toggle-group skeleton`
- Modify: `components/map/map-controls.tsx` (segmen layer baris ~141, periode ~184, basemap ~321/387, toggle Zona Krisis/Radar ~284/358)
- Modify: `app/globals.css` (`.map-ux-action` baris ~240 ke token bila masih hex)
- Create: `tests/map-controls-theme.test.ts`

**Interfaces:**
- Consumes: token Task 3.
- Produces: `components/ui/skeleton.tsx` (`Skeleton`) — dipakai `StoreWeatherSection` (Task 2) bila dikerjakan sesudahnya; bila Task 2 sudah selesai, ganti `Loader2` cuaca dengan `Skeleton` di task ini.

- [ ] **Step 1: Tulis test gagal** `tests/map-controls-theme.test.ts`:
  - `uses ToggleGroup`: `map-controls.tsx` mengimpor dari `@/components/ui/toggle-group`.
  - `no dark hardcoded fills`: `map-controls.tsx` tidak mengandung `bg-black`, `bg-slate-9`, `bg-zinc-9`, `bg-neutral-9`, atau `#` hex.
  - `toggles announce state`: tombol Zona Krisis dan Radar Cuaca memakai `aria-pressed` atau item toggle-group.
- [ ] **Step 2: Jalankan** → FAIL.
- [ ] **Step 3: Tambahkan komponen** dengan `pnpm exec shadcn add toggle-group skeleton`; periksa hasilnya memakai Base UI (style `base-mira`) dan lucide.
- [ ] **Step 4: Refaktor** segmen Layer (Semua/Gempa/Banjir/Toko), Periode (24 Jam/3 Hari), dan Basemap (Dark/Light/OSM) menjadi `ToggleGroup` tunggal-pilih; Zona Krisis dan Radar Cuaca menjadi `Toggle` dengan teks status. Item aktif `bg-primary text-primary-foreground`. Tinggi kontrol 36px.
- [ ] **Step 5: Jalankan test** → PASS; `pnpm typecheck` → 0 error.
- [ ] **Step 6: Cek manual** basemap Dark, Light, OSM × tema light dan dark: kontrol terbaca, tombol aktif biru SIAGA, fokus keyboard terlihat (ring 3px primary/50).
- [ ] **Step 7: Commit**

```bash
git add components/ui/toggle-group.tsx components/ui/toggle.tsx components/ui/skeleton.tsx components/map/map-controls.tsx components/map/store-weather-section.tsx app/globals.css tests/map-controls-theme.test.ts
git commit -m "feat(map): restyle map controls with toggle groups in SIAGA colors"
```

### Task 6: Verifikasi CI dan visual

**Files:** tidak ada perubahan kode kecuali perbaikan hasil verifikasi.

- [ ] **Step 1:** `npx tsx --test tests/map-cluster-zoom.test.ts tests/map-detail-panel-unification.test.ts tests/ui-theme-tokens.test.ts tests/map-controls-theme.test.ts` → semua PASS.
- [ ] **Step 2:** `pnpm typecheck`, `npx tsx scripts/test-web-worker-separation.ts`, `npx tsx scripts/test-production-packaging-clean.ts`, `node scripts/migrate-production.mjs --validate-only` → semua lulus.
- [ ] **Step 3:** `pnpm build` → sukses.
- [ ] **Step 4:** Screenshot dev server: Dashboard, Peta Monitoring (cluster diklik, panel toko tampilan biasa dan layar penuh), di 1440px, 768px, 375px, light dan dark. Simpan di scratchpad, tunjukkan ke pengguna.

### Task 7: Audit antislop seluruh project

**Files:**
- Create: `anti-slop/audit-001-2026-12-02.md`

- [ ] **Step 1:** Baca `.claude/skills/antislop/SKILL.md`, `antislop-ui`, `antislop-human`, `antislop-layoutmobile`, `antislop-copywriting`.
- [ ] **Step 2:** Audit `app/` dan `components/` terhadap aturan antislop, `design.md`, dan Global Constraints. Kelompokkan per area: Peta, Dashboard, Laporan & modal, Notifikasi, Admin/Pengaturan, Login, Mobile. Sertakan jumlah warna hardcoded per file yang tersisa.
- [ ] **Step 3:** Tulis temuan bernomor: nomor, aturan (R-XX), file:baris, alasan satu baris, prioritas (Hard Gate = HIGH, Purpose-Gate = MEDIUM, Quality Locks = LOW).
- [ ] **Step 4:** Serahkan daftar ke pengguna untuk memilih nomor. Tidak ada perubahan kode di task ini.
- [ ] **Step 5: Commit**

```bash
git add anti-slop/audit-001-2026-12-02.md
git commit -m "docs(ui): add antislop audit 001 for SIAGA"
```
