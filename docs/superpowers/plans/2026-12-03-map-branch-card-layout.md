# Layout Peta: Label Cabang dan Kartu Cabang Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Peta nasional hanya memberi label pada cabang merah/kuning (semua berlabel mulai zoom 6), klik cabang membuka kartu di peta dengan tombol "Fokus ke Cabang Ini", panel kanan "Agregasi Cabang" dihapus, dan hanya satu detail aktif.

**Architecture:** Status cabang memakai ringkasan penilaian V1 + MMI yang sama dengan dashboard (`/api/earthquakes/[id]/assessment` + `deriveQuakeCardStatus`). Kartu dirender di `Popup` Leaflet pada penanda cabang dengan kerangka kartu bersama yang juga dipakai kartu gempa dan banjir. Zoom "Fokus" memakai `getClusterZoomTarget` + `ClusterZoomController` dari fase 1.

**Tech Stack:** Next.js 16, react-leaflet 5, Tailwind v4 token SIAGA, `node:test` via `npx tsx --test`.

**Spec:** `docs/superpowers/specs/2026-12-03-map-branch-card-layout-design.md`

## Global Constraints

- Merah/kuning/hijau cabang = `deriveQuakeCardStatus({ magnitude, assessment, branch })`; tidak lagi dari `dangerCount`/`warningCount`.
- Zoom ≤ 5: cabang tanpa status merah/kuning tampil sebagai titik tanpa label. Zoom 6–7: semua cabang berlabel. Zoom ≥ 8 tidak berubah.
- Warna selalu disertai teks status. Token `incident-red/amber/green`, tombol utama `bg-primary text-primary-foreground`.
- Satu detail aktif: popup cabang/gempa/banjir dan panel toko tidak pernah terbuka bersamaan.
- Isi kartu banjir tidak berubah; hanya tombolnya menjadi primary navy.
- Tidak ada commit tanpa permintaan pengguna (memory `no-auto-commit`).

## Review Focus

1. **Mode Toko tanpa gempa terfokus**: semua cabang netral (tanpa merah/kuning), zoom ≤ 5 tampil titik, zoom 6–7 berlabel. → Task 1 test `no assessment means neutral`.
2. **Cabang satu toko** atau semua toko satu koordinat: "Fokus" tetap memperbesar (fallback center). → Task 1 test `single-store branch focus target`.
3. **Filter Zona Krisis aktif** (`incidentOnly`): cabang tanpa toko terdampak tetap disembunyikan seperti sekarang. → Task 4 tetap memakai filter lama; cek manual.
4. **Tema gelap**: popup kartu memakai `bg-card text-card-foreground`, bukan putih tetap. → Task 3 test `card uses theme tokens`.
5. **Layer Tiket AHO**: kartu menampilkan toko bertiket, persen, dan total tiket. → Task 3 test `AHO variant`.

---

### Task 1: Status dan tampilan penanda cabang (fungsi murni)

**Files:**
- Create: `lib/map/branch-map-status.ts`
- Test: `tests/map-branch-status.test.ts`

**Interfaces:**
- Consumes: `deriveQuakeCardStatus`, `EarthquakeAssessmentSummary`, `QuakeCardStatus` dari `lib/earthquake-dashboard-status.ts`; `getClusterZoomTarget`, `ClusterZoomTarget` dari `lib/map/cluster-zoom.ts`.
- Produces:
  - `type BranchAssessmentInput = { magnitude: number; summary: EarthquakeAssessmentSummary } | null`
  - `getBranchStatus(branch: string, input: BranchAssessmentInput): QuakeCardStatus | null` — null bila tidak ada gempa terfokus.
  - `getBranchMarkerVariant(status: QuakeCardStatus | null, zoom: number): "dot" | "pill"` — `"pill"` bila zoom ≥ 6, atau tone merah/kuning; selain itu `"dot"`.
  - `getBranchFocusTarget(points: ReadonlyArray<{ latitude: number; longitude: number }>, zoom: number): ClusterZoomTarget`.

- [ ] **Step 1: Tulis test gagal**: `no assessment means neutral` (`getBranchStatus("LAMPUNG", null) === null`, varian zoom 5 = `"dot"`, zoom 6 = `"pill"`); `red branch keeps its label nationally` (summary FINALIZED LAMPUNG:2 → tone red, varian zoom 4 = `"pill"`); `green branch is a dot nationally` (JEMBER di summary yang sama → tone green, zoom 4 = `"dot"`); `amber while waiting is labelled` (WAITING_WINDOW → `"pill"` di zoom 4); `below M4 is neutral green dot` (magnitude 3.2 → green, `"dot"`); `single-store branch focus target` (satu titik → `kind: "center"`).
- [ ] **Step 2: Jalankan** `npx tsx --test tests/map-branch-status.test.ts` → FAIL (modul belum ada).
- [ ] **Step 3: Implementasi** di `lib/map/branch-map-status.ts`.
- [ ] **Step 4: Jalankan test** → PASS.

### Task 2: Hook penilaian bersama dan data ke peta

**Files:**
- Create: `lib/use-earthquake-assessment.ts` (client hook)
- Modify: `app/(siaga)/page.tsx` (pakai hook, hapus fetch inline), `app/(siaga)/monitoring/page.tsx`, `components/map/map-view.tsx`, `components/map/map-inner.tsx` (prop baru)
- Test: `tests/map-branch-status.test.ts` (tambah pemeriksaan sumber)

**Interfaces:**
- Produces: `useEarthquakeAssessment(quakeId: string | null | undefined): EarthquakeAssessmentSummary` — fetch `/api/earthquakes/{id}/assessment`, ulang tiap 60 dtk, abort saat ganti id.
- Produces: prop `branchAssessment?: BranchAssessmentInput` di `MapView` dan `MapInner`. Monitoring page mengisinya hanya di mode Kejadian dengan gempa `selectedEarthquake ?? latestEq`.

- [ ] **Step 1: Tambah test gagal** `dashboard and monitoring share the assessment hook`: `app/(siaga)/page.tsx` dan `app/(siaga)/monitoring/page.tsx` mengimpor `useEarthquakeAssessment`; dashboard tidak lagi memuat `/assessment` secara langsung (`fetch(` + `/assessment` tidak muncul di page.tsx).
- [ ] **Step 2: Jalankan** → FAIL.
- [ ] **Step 3: Implementasi** hook, ganti fetch dashboard, alirkan `branchAssessment` ke peta.
- [ ] **Step 4: Jalankan test + `pnpm typecheck`** → PASS, 0 error.

### Task 3: Kerangka kartu dan kartu cabang

**Files:**
- Create: `components/map/map-card-frame.tsx`, `components/map/branch-map-card.tsx`
- Test: `tests/map-branch-card.test.tsx`

**Interfaces:**
- Produces: `MapCardFrame({ icon, eyebrow, title, onClose, children, action }: { icon: ReactNode; eyebrow?: string; title: string; onClose?: () => void; children: ReactNode; action?: { label: string; onClick: () => void } })` — `bg-card text-card-foreground`, tombol aksi `bg-primary text-primary-foreground` tinggi ≥ 36px (44px di < lg).
- Produces: `BranchMapCard({ branch, status, mode, onFocus }: { branch: BranchAggregationData; status: QuakeCardStatus | null; mode: "event" | "store" | "aho"; onFocus: () => void })`.

- [ ] **Step 1: Tulis test gagal** (render statis): `event variant shows status text and counts` (teks label status, "Total toko", "Prioritas pantau", "Perlu perhatian", kelas `incident-red` untuk tone red); `AHO variant` ("Toko bertiket AHO", persen, "Total tiket aktif"); `store variant shows total only` (tidak ada "Prioritas pantau"); `focus button text` ("Fokus ke Cabang Ini", tanpa "(Perbesar Peta)"); `card uses theme tokens` (`bg-card`, tidak ada `bg-white`).
- [ ] **Step 2: Jalankan** `npx tsx --test tests/map-branch-card.test.tsx` → FAIL.
- [ ] **Step 3: Implementasi** kedua komponen.
- [ ] **Step 4: Jalankan test** → PASS.

### Task 4: Penanda cabang, popup kartu, satu detail aktif

**Files:**
- Modify: `components/map/map-marker-icons.ts` (`createBranchFlagIcon` menerima varian `"dot" | "pill"` dan tone dari status, bukan `dangerCount`)
- Modify: `components/map/map-inner.tsx` (dua blok penanda cabang ±1028 dan ±1186: `Popup` + `BranchMapCard`, tombol Fokus → `setClusterZoomTarget(getBranchFocusTarget(...))`; agregasi menyimpan titik toko per cabang; hapus `onSelectBranch`/`selectedBranch`; tutup popup saat toko dipilih; tooltip tanpa "Klik untuk ringkasan")
- Modify: `components/map/map-view.tsx`, `app/(siaga)/monitoring/page.tsx` (hapus state/prop `selectedBranch`; `popupopen` menutup panel toko)
- Modify: `components/map/location-detail-panel.tsx` (hapus tampilan `if (branch)` dan prop `branch`)
- Test: `tests/map-branch-card.test.tsx` (tambah pemeriksaan sumber)

- [ ] **Step 1: Tambah test gagal**: `branch side panel is gone` (`location-detail-panel.tsx` tanpa "Agregasi Cabang"/"Fokus ke Cabang Ini (Perbesar Peta)"; `monitoring/page.tsx` tanpa `setSelectedBranch`); `map renders branch card popups` (`map-inner.tsx` memuat `<BranchMapCard` dan `getBranchMarkerVariant(`; tidak memuat `Klik untuk ringkasan`); `marker colour no longer from radius counts` (`map-marker-icons.ts` tidak membaca `dangerCount`/`warningCount` untuk warna).
- [ ] **Step 2: Jalankan** → FAIL.
- [ ] **Step 3: Implementasi** sesuai Files.
- [ ] **Step 4: Jalankan semua test peta + `pnpm typecheck`** → PASS.

### Task 5: Kartu gempa dan banjir memakai kerangka bersama

**Files:**
- Modify: `components/map/map-inner.tsx` (popup gempa ±913, `FloodMarkerAndPopup` ±250)
- Test: `tests/map-branch-card.test.tsx`

- [ ] **Step 1: Tambah test gagal**: `quake and flood popups use MapCardFrame` (`map-inner.tsx` memakai `<MapCardFrame` ≥ 3 kali); `V1 note is collapsible` (teks "Apa itu V1?" ada, paragraf "Radius V1 adalah batas pencarian awal" berada di dalam `<details>`); `flood action is primary navy` (tidak ada `bg-blue-600` di blok banjir).
- [ ] **Step 2: Jalankan** → FAIL.
- [ ] **Step 3: Implementasi**: isi kartu banjir dipertahankan apa adanya di dalam kerangka.
- [ ] **Step 4: Jalankan test** → PASS.

### Task 6: Verifikasi

- [ ] `npx tsx --test tests/map-branch-status.test.ts tests/map-branch-card.test.tsx tests/map-cluster-zoom.test.ts tests/map-detail-panel-unification.test.ts tests/map-controls-theme.test.ts tests/earthquake-dashboard-status.test.tsx tests/final-review-fixes.test.tsx` → semua PASS.
- [ ] `pnpm typecheck`, `npx tsx scripts/test-web-worker-separation.ts`, `npx tsx scripts/test-production-packaging-clean.ts`, `pnpm build` → lulus.
- [ ] Laporkan ke pengguna; cek visual di browser dilakukan pengguna (tanpa screenshot dari Claude, permintaan pengguna).
