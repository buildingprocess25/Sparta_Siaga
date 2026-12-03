import type { Pool } from "pg";
import { getDbPool } from "@/lib/db";
import type { StoredFileCategory } from "@/lib/google-drive/folder-policy";

export type StoredFileSyncStatus = "SYNCED" | "PENDING" | "FAILED";

export interface StoredFileRecord {
  storageKey: string;
  category: StoredFileCategory;
  reportId: string;
  mimeType: string;
  fileSize: number;
  originalName: string | null;
  branch: string | null;
  locationName: string | null;
  driveFileId: string | null;
  driveFolderId: string | null;
  syncStatus: StoredFileSyncStatus;
  syncAttempts: number;
  lastError: string | null;
  localPath: string | null;
}

export interface StoredFileRegistry {
  /** Resolves false when nothing was recorded because the table does not exist yet. */
  register(record: Omit<StoredFileRecord, "syncAttempts" | "lastError">): Promise<boolean>;
  find(storageKey: string): Promise<StoredFileRecord | null>;
  listPending(limit: number): Promise<StoredFileRecord[]>;
  markSynced(storageKey: string, driveFileId: string, driveFolderId: string, keepLocalPath: string | null): Promise<void>;
  markFailed(storageKey: string, error: string, maxAttempts: number): Promise<void>;
}

const MISSING_TABLE = "42P01";
let warnedMissingTable = false;

function isMissingTable(error: unknown): boolean {
  if ((error as { code?: string })?.code !== MISSING_TABLE) return false;
  if (!warnedMissingTable) {
    warnedMissingTable = true;
    console.warn("[stored-files] Tabel stored_files belum ada (migration 022 belum dijalankan); file tetap di volume.");
  }
  return true;
}

function mapRow(row: Record<string, unknown>): StoredFileRecord {
  return {
    storageKey: String(row.storage_key),
    category: row.category as StoredFileCategory,
    reportId: String(row.report_id),
    mimeType: String(row.mime_type),
    fileSize: Number(row.file_size ?? 0),
    originalName: (row.original_name as string | null) ?? null,
    branch: (row.branch as string | null) ?? null,
    locationName: (row.location_name as string | null) ?? null,
    driveFileId: (row.drive_file_id as string | null) ?? null,
    driveFolderId: (row.drive_folder_id as string | null) ?? null,
    syncStatus: row.sync_status as StoredFileSyncStatus,
    syncAttempts: Number(row.sync_attempts ?? 0),
    lastError: (row.last_error as string | null) ?? null,
    localPath: (row.local_path as string | null) ?? null,
  };
}

/** Postgres-backed registry. Every call tolerates a missing table (migration 022 not applied yet). */
export function createStoredFileRegistry(pool: Pick<Pool, "query"> = getDbPool()): StoredFileRegistry {
  return {
    async register(r) {
      try {
        await pool.query(
          `INSERT INTO stored_files (storage_key, category, report_id, mime_type, file_size, original_name, branch,
             location_name, drive_file_id, drive_folder_id, sync_status, local_path, synced_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12, CASE WHEN $11 = 'SYNCED' THEN NOW() END)
           ON CONFLICT (storage_key) DO UPDATE SET
             drive_file_id = EXCLUDED.drive_file_id, drive_folder_id = EXCLUDED.drive_folder_id,
             sync_status = EXCLUDED.sync_status, local_path = EXCLUDED.local_path, updated_at = NOW(),
             synced_at = EXCLUDED.synced_at`,
          [r.storageKey, r.category, r.reportId, r.mimeType, r.fileSize, r.originalName, r.branch, r.locationName,
            r.driveFileId, r.driveFolderId, r.syncStatus, r.localPath]
        );
        return true;
      } catch (error) {
        if (!isMissingTable(error)) throw error;
        return false;
      }
    },
    async find(storageKey) {
      try {
        const { rows } = await pool.query(`SELECT * FROM stored_files WHERE storage_key = $1`, [storageKey]);
        return rows[0] ? mapRow(rows[0]) : null;
      } catch (error) {
        if (isMissingTable(error)) return null;
        throw error;
      }
    },
    async listPending(limit) {
      try {
        const { rows } = await pool.query(
          `SELECT * FROM stored_files WHERE sync_status = 'PENDING' ORDER BY updated_at ASC LIMIT $1`,
          [limit]
        );
        return rows.map(mapRow);
      } catch (error) {
        if (isMissingTable(error)) return [];
        throw error;
      }
    },
    async markSynced(storageKey, driveFileId, driveFolderId, keepLocalPath) {
      await pool.query(
        `UPDATE stored_files SET drive_file_id = $2, drive_folder_id = $3, sync_status = 'SYNCED', local_path = $4,
           last_error = NULL, synced_at = NOW(), updated_at = NOW() WHERE storage_key = $1`,
        [storageKey, driveFileId, driveFolderId, keepLocalPath]
      );
    },
    async markFailed(storageKey, error, maxAttempts) {
      await pool.query(
        `UPDATE stored_files SET sync_attempts = sync_attempts + 1, last_error = $2, updated_at = NOW(),
           sync_status = CASE WHEN sync_attempts + 1 >= $3 THEN 'FAILED' ELSE 'PENDING' END
         WHERE storage_key = $1`,
        [storageKey, error.slice(0, 1000), maxAttempts]
      );
    },
  };
}
