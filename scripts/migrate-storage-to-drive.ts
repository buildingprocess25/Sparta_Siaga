/**
 * Moves report files that were stored on the volume before Google Drive became the primary store.
 *
 * Run from the SIAGA container terminal (folder /app), after migration 022 and the GOOGLE_* env:
 *   node node_modules/tsx/dist/cli.mjs scripts/migrate-storage-to-drive.ts            # dry run, changes nothing
 *   node node_modules/tsx/dist/cli.mjs scripts/migrate-storage-to-drive.ts --apply    # upload
 *
 * Idempotent: files already registered as SYNCED are skipped. Files that cannot be matched to a report
 * are listed and left untouched.
 */
import fs from "fs/promises";
import path from "path";
import { getDbPool, closeDbPool } from "../lib/db";
import { getPrivateStoragePaths } from "../lib/storage-config";
import { getDriveConfig } from "../lib/google-drive/client";
import type { StoredFileCategory } from "../lib/google-drive/folder-policy";
import { createStoredFileRegistry } from "../lib/storage/stored-file-registry";
import { storeFile } from "../lib/storage/stored-file-service";

const MIME_BY_EXT: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".pdf": "application/pdf",
};

/** Report id a storage key belongs to, using the key prefixes written by each storage module. */
export function matchReportId(fileName: string, category: StoredFileCategory, reportIds: string[]): string | null {
  const sanitized = (id: string) => id.replace(/[^a-zA-Z0-9_-]/g, "_");
  for (const id of reportIds) {
    const s = sanitized(id);
    const prefixes =
      category === "inspection" || category === "progress"
        ? [`wm_${s}_`, `orig_${s}_`]
        : category === "milestone"
          ? [`doc_${s}_`]
          : [`${s}_`];
    if (prefixes.some((p) => fileName.startsWith(p))) return id;
  }
  return null;
}

async function main() {
  const apply = process.argv.includes("--apply");
  if (apply && !getDriveConfig()) {
    console.error("GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET / GOOGLE_REFRESH_TOKEN / GOOGLE_DRIVE_ROOT_FOLDER_ID belum lengkap.");
    process.exit(1);
  }

  const pool = getDbPool();
  const registry = createStoredFileRegistry(pool);
  // Longest ids first so "LAP-1" never claims files of "LAP-10".
  const reportIds = (await pool.query<{ id: string }>(`SELECT id FROM incidents`)).rows
    .map((r) => r.id)
    .sort((a, b) => b.length - a.length);

  const paths = getPrivateStoragePaths();
  const dirs: Array<[StoredFileCategory, string]> = [
    ["inspection", paths.inspection],
    ["progress", paths.progress],
    ["milestone", paths.milestones],
    ["readiness", paths.readiness],
  ];

  const summary: Record<string, { found: number; uploaded: number; pending: number; skipped: number; unmatched: string[] }> = {};
  for (const [category, dir] of dirs) {
    const stats = (summary[category] = { found: 0, uploaded: 0, pending: 0, skipped: 0, unmatched: [] as string[] });
    const names = await fs.readdir(dir).catch(() => [] as string[]);
    for (const name of names) {
      const localPath = path.join(dir, name);
      if (!(await fs.stat(localPath)).isFile()) continue;
      stats.found++;
      const existing = await registry.find(name);
      if (existing?.syncStatus === "SYNCED") {
        stats.skipped++;
        continue;
      }
      const reportId = matchReportId(name, category, reportIds);
      if (!reportId) {
        stats.unmatched.push(name);
        continue;
      }
      if (!apply) continue;
      const outcome = await storeFile({
        category,
        storageKey: name,
        reportId,
        buffer: await fs.readFile(localPath),
        mimeType: MIME_BY_EXT[path.extname(name).toLowerCase()] ?? "application/octet-stream",
        originalName: name,
        localPath,
      });
      if (outcome === "SYNCED") stats.uploaded++;
      else stats.pending++;
    }
  }

  console.log(apply ? "MODE: --apply" : "MODE: dry run (tidak ada yang diubah). Tambahkan --apply untuk mengunggah.");
  for (const [category, s] of Object.entries(summary)) {
    console.log(
      `${category}: ditemukan ${s.found}, sudah di Drive ${s.skipped}, diunggah ${s.uploaded}, tertunda ${s.pending}, tanpa laporan ${s.unmatched.length}`
    );
    for (const name of s.unmatched.slice(0, 20)) console.log(`  - tanpa laporan: ${name}`);
  }
  await closeDbPool();
}

if (process.argv[1]?.endsWith("migrate-storage-to-drive.ts")) {
  main().catch(async (error) => {
    console.error("Migrasi gagal:", (error as Error)?.message);
    await closeDbPool().catch(() => {});
    process.exit(1);
  });
}
