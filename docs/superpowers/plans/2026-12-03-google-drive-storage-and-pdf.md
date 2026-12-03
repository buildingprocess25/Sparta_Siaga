# Google Drive Storage dan PDF Format Engineering — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Semua file laporan baru tersimpan privat di Google Drive (dengan antrean bila Drive gangguan) dan ketiga PDF laporan memakai layout sparta-engineering dengan foto tertanam.

**Architecture:** Fasad penyimpanan (`lib/storage/stored-file-service.ts`) dipasang di belakang `save*`/`get*` per kategori yang sudah ada, dicatat di tabel `stored_files`. Worker daemon menyinkronkan `PENDING`. PDF dibangun ulang dengan `pdf-lib` dalam satu modul layout.

**Tech Stack:** Next.js 16, `googleapis` (OAuth2 refresh token, pola `sparta-engineering/lib/google-drive/client.ts`), `pdf-lib`, PostgreSQL, `node:test` via `npx tsx --test`.

**Spec:** `docs/superpowers/specs/2026-12-03-google-drive-storage-and-pdf-design.md`

## Global Constraints

- Env: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`, `GOOGLE_DRIVE_ROOT_FOLDER_ID`; dummy `GOOGLE_DRIVE_ROOT_FOLDER_ID_DUMMY` (wajib ≠ root actual). Tidak pernah ditulis ke repo, log, atau respons API.
- Tidak ada `permissions.create`; file Drive tidak pernah publik.
- Env Drive kosong atau Drive gagal → simpan ke volume, `sync_status = 'PENDING'`; upload petugas tidak gagal karena Drive.
- `storageKey` dan URL endpoint yang sudah ada tidak berubah.
- Salinan lokal dihapus hanya setelah ukuran file Drive = ukuran lokal.
- Migration baru `022_drive_file_registry.sql`: aditif, LF, tanpa data.
- Tidak ada commit tanpa permintaan pengguna. Test dijalankan di akhir (permintaan pengguna).

## Review Focus

1. **File lama tanpa baris registri** tetap terbaca dari volume. → Task 3 test `legacy key reads local`.
2. **Drive gagal saat simpan** → file di volume, `PENDING`, hasil `save*` tetap sukses. → Task 3 test `drive failure queues`.
3. **Ekosistem dummy tanpa root dummy** tidak pernah memanggil Drive dan tidak menulis registri. → Task 3 test `dummy without root stays local`.
4. **Foto gagal dibaca saat PDF dibuat** → kotak placeholder, PDF tetap jadi. → Task 6 test `missing photo placeholder`.
5. **Nama cabang/toko berisi `/` atau kosong** → segmen folder disanitasi. → Task 1 test `sanitize segments`.

---

### Task 1: Klien Drive dan kebijakan folder

**Files:** Create `lib/google-drive/client.ts`, `lib/google-drive/files.ts`, `lib/google-drive/folder-policy.ts`; Modify `package.json` (`googleapis`, `pdf-lib`); Test `tests/drive-storage.test.ts`.

**Interfaces (Produces):**
- `getDriveConfig(): { rootFolderId: string } | null` — null bila env tidak lengkap; dummy memakai `GOOGLE_DRIVE_ROOT_FOLDER_ID_DUMMY` dan menolak bila sama dengan root actual.
- `ensureDriveFolder(segments: string[]): Promise<string>`; `uploadDriveFile({ folderId, name, mimeType, buffer }): Promise<{ fileId: string; size: number }>`; `downloadDriveFile(fileId): Promise<Buffer>`.
- `sanitizeDriveSegment(value: string): string`; `reportFolderSegments(input: { branch: string; reportId: string; locationName: string }): string[]`; `categoryFolder(category: StoredFileCategory): string` (`01 Pemeriksaan`, `02 Kesiapan Kerja`, `03 Progres`, `04 Milestone`, final PDF di folder laporan).

### Task 2: Registri file (migration + repository)

**Files:** Create `database/migrations/022_drive_file_registry.sql`, `lib/storage/stored-file-registry.ts`.

**Interfaces (Produces):** `type StoredFileCategory = "inspection" | "readiness" | "progress" | "milestone" | "final_pdf"`; tabel `stored_files` sesuai spec; `registerStoredFile(record)`, `findStoredFile(storageKey)`, `listPendingStoredFiles(limit)`, `markStoredFileSynced(storageKey, driveFileId, folderId)`, `markStoredFileFailed(storageKey, error)`. Semua toleran bila tabel belum ada (kembalikan null / no-op + peringatan sekali).

### Task 3: Fasad penyimpanan dan sambungan ke kategori yang ada

**Files:** Create `lib/storage/stored-file-service.ts`; Modify `lib/inspection-storage.ts`, `lib/progress-storage.ts`, `lib/milestone-storage.ts`, `lib/work-readiness-server.ts` (setelah tulis lokal → `storeFile`; baca → `readStoredFile` dulu, lalu volume).

**Interfaces (Produces):** `storeFile({ category, storageKey, reportId, buffer, mimeType, originalName, localPath }): Promise<"SYNCED" | "PENDING" | "LOCAL_ONLY">`; `readStoredFile(storageKey): Promise<Buffer | null>` (Drive + cache disk di `<storage>/.drive-cache`, batas 500 MB); `syncPendingFiles(limit = 25): Promise<{ synced: number; failed: number }>`.

Tests: `legacy key reads local`, `drive failure queues`, `dummy without root stays local`, `synced file reads from drive`, `local copy removed only after size match` (Drive client dan registri disuntik lewat parameter `deps`).

### Task 4: Worker sinkron dan migrasi file lama

**Files:** Modify `lib/server-daemon.ts` (panggil `syncPendingFiles` tiap siklus, di luar mode dummy tanpa root/read-only); Create `scripts/migrate-storage-to-drive.ts` (dry-run default, `--apply`, idempoten, laporan per kategori).

### Task 5: Perbaikan kecil terkait

**Files:** Modify `app/api/incidents/[id]/export/pdf/route.ts` (redirect relatif: `new Response(null, { status: 307, headers: { Location: withAppBasePath(target) } })`); `tests/dummy-ecosystem.test.ts` (jumlah izin role 50 → 52 mengikuti katalog terbaru).

### Task 6: PDF format Engineering

**Files:** Create `lib/pdf/report-layout.ts` (pdf-lib: header PT SAT + logo `public/icons/icon-192x192.png`, kotak metadata 2 kolom, tabel, grid foto 2 kolom, tanda tangan 3 tingkat, footer halaman + waktu cetak WIB); Modify `lib/pdf-generator.ts` (ketiga `generate*` menjadi `async` dan memakai layout), route `initial-pdf`, `monitoring-pdf`, `final-pdf`, `final-bundle` (await, foto lewat `readStoredFile`/`get*`); `lib/completion-approval-service.ts` (setelah case close, unggah PDF final via `storeFile({ category: "final_pdf" })`, kegagalan tidak membatalkan close).

Tests: `pdf has engineering header and metadata`, `signature roles`, `missing photo placeholder`, `valid xref` (`tests/report-pdf-layout.test.ts`).

### Task 7: Verifikasi

`npx tsx --test tests/drive-storage.test.ts tests/report-pdf-layout.test.ts` + test terkait, `pnpm typecheck`, skrip CI, `node scripts/migrate-production.mjs --validate-only`, `pnpm build`. Tidak ada screenshot (permintaan pengguna).
