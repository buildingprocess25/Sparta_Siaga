import type { Pool, PoolClient } from "pg";
import { getDbPool } from "@/lib/db";
import { MAX_EXISTING_PHOTOS } from "./naming";

export interface ExistingPhotoRow {
  driveFileId: string;
  storeCode: string;
  storeFolderName: string;
  regionalFolder: string | null;
  branchFolder: string | null;
  fileName: string;
  caption: string;
  sortOrder: number;
  mimeType: string;
  fileSize: number | null;
  driveModifiedAt: string | null;
}

function mapRow(r: Record<string, unknown>): ExistingPhotoRow {
  return {
    driveFileId: r.drive_file_id as string,
    storeCode: r.store_code as string,
    storeFolderName: r.store_folder_name as string,
    regionalFolder: (r.regional_folder as string) ?? null,
    branchFolder: (r.branch_folder as string) ?? null,
    fileName: r.file_name as string,
    caption: r.caption as string,
    sortOrder: Number(r.sort_order),
    mimeType: r.mime_type as string,
    fileSize: r.file_size == null ? null : Number(r.file_size),
    driveModifiedAt: r.drive_modified_at ? new Date(r.drive_modified_at as string).toISOString() : null,
  };
}

function isMissingTable(err: unknown): boolean {
  return (err as { code?: string })?.code === "42P01";
}

/** Existing photos of one store in file order. Empty when the index table is not migrated yet. */
export async function listExistingPhotos(storeCode: string, pool: Pool = getDbPool()): Promise<ExistingPhotoRow[]> {
  try {
    const res = await pool.query(
      `SELECT * FROM store_existing_photos WHERE store_code = $1 ORDER BY sort_order, file_name LIMIT $2`,
      [storeCode, MAX_EXISTING_PHOTOS]
    );
    return res.rows.map(mapRow);
  } catch (err) {
    if (isMissingTable(err)) return [];
    throw err;
  }
}

export async function getExistingPhoto(storeCode: string, driveFileId: string, pool: Pool = getDbPool()): Promise<ExistingPhotoRow | null> {
  try {
    const res = await pool.query(
      `SELECT * FROM store_existing_photos WHERE store_code = $1 AND drive_file_id = $2`,
      [storeCode, driveFileId]
    );
    return res.rows[0] ? mapRow(res.rows[0]) : null;
  } catch (err) {
    if (isMissingTable(err)) return null;
    throw err;
  }
}

/** Replaces one store's rows with what the index run found in Drive. */
export async function replaceStorePhotos(client: PoolClient, storeCode: string, rows: ExistingPhotoRow[]): Promise<void> {
  const ids = rows.map((r) => r.driveFileId);
  await client.query(
    `DELETE FROM store_existing_photos WHERE store_code = $1 AND NOT (drive_file_id = ANY($2::text[]))`,
    [storeCode, ids]
  );
  for (const r of rows) {
    await client.query(
      `INSERT INTO store_existing_photos
         (drive_file_id, store_code, store_folder_name, regional_folder, branch_folder, file_name, caption,
          sort_order, mime_type, file_size, drive_modified_at, indexed_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,NOW())
       ON CONFLICT (drive_file_id) DO UPDATE SET
         store_code = EXCLUDED.store_code, store_folder_name = EXCLUDED.store_folder_name,
         regional_folder = EXCLUDED.regional_folder, branch_folder = EXCLUDED.branch_folder,
         file_name = EXCLUDED.file_name, caption = EXCLUDED.caption, sort_order = EXCLUDED.sort_order,
         mime_type = EXCLUDED.mime_type, file_size = EXCLUDED.file_size,
         drive_modified_at = EXCLUDED.drive_modified_at, indexed_at = NOW()`,
      [r.driveFileId, r.storeCode, r.storeFolderName, r.regionalFolder, r.branchFolder, r.fileName, r.caption,
       r.sortOrder, r.mimeType, r.fileSize, r.driveModifiedAt]
    );
  }
}
