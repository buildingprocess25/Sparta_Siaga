/**
 * Indexes the existing store photos in Google Drive (STORE PHOTOS / Regional / Cabang / <KODE>_<NAMA>)
 * into table store_existing_photos. Drive is only read; nothing is moved, renamed or shared.
 *
 * Run from the SIAGA container terminal (folder /app), after migration 023 and env STORE_PHOTOS_ROOT_FOLDER_ID:
 *   node node_modules/tsx/dist/cli.mjs scripts/index-store-photos.ts                          # dry run
 *   node node_modules/tsx/dist/cli.mjs scripts/index-store-photos.ts --apply                  # all regionals
 *   node node_modules/tsx/dist/cli.mjs scripts/index-store-photos.ts --apply --regional="Regional 4"
 *
 * Safe to repeat: each store's rows are replaced with what Drive holds now.
 */
import { getDbPool, closeDbPool } from "../lib/db";
import { getDriveConfig, getDriveClient } from "../lib/google-drive/client";
import { listDriveChildren } from "../lib/google-drive/files";
import { isDummyEnvironment, isDummyEnvironmentRequested } from "../lib/environment-policy";
import { indexStorePhotos } from "../lib/store-existing-photos/index-service";
import { replaceStorePhotos } from "../lib/store-existing-photos/repository";

function arg(name: string): string | null {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3).replace(/^"|"$/g, "") : null;
}

function printList(title: string, items: string[], limit = 30) {
  if (items.length === 0) return;
  console.log(`\n${title} (${items.length}):`);
  for (const item of items.slice(0, limit)) console.log(`  - ${item}`);
  if (items.length > limit) console.log(`  ... dan ${items.length - limit} lainnya`);
}

async function main() {
  // Actual store photos never go into the dummy database.
  if (isDummyEnvironment() || isDummyEnvironmentRequested()) throw new Error("Indeks foto existing tidak dijalankan di Ekosistem Dummy.");
  const apply = process.argv.includes("--apply");
  const rootFolderId = (process.env.STORE_PHOTOS_ROOT_FOLDER_ID ?? "").trim();
  if (!rootFolderId) throw new Error("STORE_PHOTOS_ROOT_FOLDER_ID belum diisi.");
  if (!getDriveConfig()) throw new Error("Kredensial Google Drive (GOOGLE_*) belum lengkap.");

  const drive = getDriveClient();
  const pool = getDbPool();
  const started = Date.now();
  console.log(apply ? "Mode APPLY: indeks ditulis ke database." : "Mode DRY RUN: tidak ada yang ditulis. Tambahkan --apply untuk menyimpan.");

  const result = await indexStorePhotos(
    { rootFolderId, regional: arg("regional"), dryRun: !apply },
    {
      listChildren: (id) => listDriveChildren(id, drive),
      saveStore: async (code, rows) => {
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          await replaceStorePhotos(client, code, rows);
          await client.query("COMMIT");
        } catch (err) {
          await client.query("ROLLBACK").catch(() => undefined);
          throw err;
        } finally {
          client.release();
        }
      },
      knownStoreCodes: async () => {
        const res = await pool.query<{ code: string }>(
          `SELECT DISTINCT UPPER(BTRIM(kode_toko)) AS code FROM stores WHERE kode_toko IS NOT NULL`
        );
        return new Set(res.rows.map((r) => r.code));
      },
      log: (line) => console.log(line),
    }
  );

  console.log(`\nRegional: ${result.regionals.join(", ") || "(tidak ada)"}`);
  console.log(`Folder toko: ${result.storeFolders}`);
  console.log(`Toko dengan foto: ${result.storesWithPhotos}`);
  console.log(`Total foto: ${result.photos}`);
  printList("Folder yang namanya tidak berpola KODE_NAMA (dilewati)", result.unparsedFolders);
  printList("Kode toko muncul di lebih dari satu folder (hanya satu folder dipakai)", result.duplicateCodes);
  printList("Kode toko tidak ada di master toko SIAGA", result.codesNotInMaster);
  printList("Folder gagal dibaca", result.failedFolders);
  console.log(`\nSelesai dalam ${Math.round((Date.now() - started) / 1000)} detik.`);
}

main()
  .catch((err) => {
    console.error(`Gagal: ${(err as Error).message}`);
    process.exitCode = 1;
  })
  .finally(() => closeDbPool());
