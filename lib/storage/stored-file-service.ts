import fs from "fs/promises";
import path from "path";
import { getPrivateStoragePaths } from "@/lib/storage-config";
import { getDriveConfig, type DriveConfig } from "@/lib/google-drive/client";
import { ensureDriveFolder, uploadDriveFile, downloadDriveFile, trashDriveFile } from "@/lib/google-drive/files";
import { storedFileFolderSegments, type StoredFileCategory } from "@/lib/google-drive/folder-policy";
import { createStoredFileRegistry, type StoredFileRegistry, type StoredFileRecord } from "./stored-file-registry";

// Google Drive is the primary store (decision 3 Dec 2026). Files are written to the volume first by the
// existing save* functions, then uploaded here. If Drive is down or not configured the file stays on the
// volume as PENDING and syncPendingFiles() uploads it later, so an officer's upload never fails because
// of Drive. After a verified upload the local copy moves into a size-capped cache instead of being kept twice.

const CACHE_LIMIT_BYTES = 500 * 1024 * 1024;
const MAX_SYNC_ATTEMPTS = 8;

export interface ReportFolderInfo {
  branch: string | null;
  locationName: string | null;
}

export interface StoredFileDeps {
  config: () => DriveConfig | null;
  registry: () => StoredFileRegistry;
  ensureFolder: (rootId: string, segments: string[]) => Promise<string>;
  upload: (p: { folderId: string; name: string; mimeType: string; buffer: Buffer }) => Promise<{ fileId: string; size: number }>;
  download: (fileId: string) => Promise<Buffer>;
  discard: (fileId: string) => Promise<void>;
  reportInfo: (reportId: string) => Promise<ReportFolderInfo>;
  cacheDir: () => string;
}

async function defaultReportInfo(reportId: string): Promise<ReportFolderInfo> {
  const { dbGetIncidentById } = await import("@/lib/incident-db");
  const report = await dbGetIncidentById(reportId).catch(() => null);
  return {
    branch: report?.branch ?? null,
    locationName: report?.locationNameSnapshot || report?.storeName || null,
  };
}

let defaultRegistry: StoredFileRegistry | null = null;

export const defaultStoredFileDeps: StoredFileDeps = {
  config: getDriveConfig,
  registry: () => (defaultRegistry ??= createStoredFileRegistry()),
  ensureFolder: (rootId, segments) => ensureDriveFolder(rootId, segments),
  upload: (p) => uploadDriveFile(p),
  download: (fileId) => downloadDriveFile(fileId),
  discard: (fileId) => trashDriveFile(fileId),
  reportInfo: defaultReportInfo,
  cacheDir: () => path.join(getPrivateStoragePaths().root, ".drive-cache"),
};

export type StoreFileOutcome = "SYNCED" | "PENDING" | "LOCAL_ONLY";

function cachePath(deps: StoredFileDeps, storageKey: string): string {
  return path.join(deps.cacheDir(), storageKey.replace(/[^a-zA-Z0-9._-]/g, "_"));
}

async function moveIntoCache(deps: StoredFileDeps, storageKey: string, localPath: string): Promise<void> {
  const target = cachePath(deps, storageKey);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.rename(localPath, target).catch(async () => {
    await fs.copyFile(localPath, target);
    await fs.unlink(localPath);
  });
  await pruneCache(deps).catch(() => {});
}

async function pruneCache(deps: StoredFileDeps): Promise<void> {
  const dir = deps.cacheDir();
  const names = await fs.readdir(dir).catch(() => [] as string[]);
  const entries = await Promise.all(
    names.map(async (name) => {
      const stat = await fs.stat(path.join(dir, name));
      return { name, size: stat.size, mtime: stat.mtimeMs };
    })
  );
  let total = entries.reduce((sum, e) => sum + e.size, 0);
  for (const entry of entries.sort((a, b) => a.mtime - b.mtime)) {
    if (total <= CACHE_LIMIT_BYTES) break;
    await fs.unlink(path.join(dir, entry.name)).catch(() => {});
    total -= entry.size;
  }
}

async function uploadRecord(
  deps: StoredFileDeps,
  config: DriveConfig,
  record: Pick<StoredFileRecord, "storageKey" | "category" | "reportId" | "mimeType" | "originalName" | "branch" | "locationName">,
  buffer: Buffer
): Promise<{ fileId: string; folderId: string }> {
  const folderId = await deps.ensureFolder(
    config.rootFolderId,
    storedFileFolderSegments(record.category, {
      branch: record.branch,
      reportId: record.reportId,
      locationName: record.locationName,
    })
  );
  const name = record.category === "final_pdf" && record.originalName ? record.originalName : record.storageKey;
  const uploaded = await deps.upload({ folderId, name, mimeType: record.mimeType, buffer });
  if (uploaded.size !== buffer.length) {
    // The registry never learns this file id, so trash it now or it stays in Drive unreferenced.
    await deps.discard(uploaded.fileId).catch((e) =>
      console.warn(`[stored-files] Gagal membuang file Drive tidak lengkap ${uploaded.fileId}:`, (e as Error)?.message)
    );
    throw new Error(`Ukuran file di Google Drive (${uploaded.size}) berbeda dari file lokal (${buffer.length})`);
  }
  return { fileId: uploaded.fileId, folderId };
}

/**
 * Registers a file that the caller already wrote to `localPath` and uploads it to Drive when possible.
 * Never throws because of Drive: failures leave the file on the volume as PENDING.
 */
export async function storeFile(
  input: {
    category: StoredFileCategory;
    storageKey: string;
    reportId: string;
    buffer: Buffer;
    mimeType: string;
    originalName?: string | null;
    localPath: string;
  },
  deps: StoredFileDeps = defaultStoredFileDeps
): Promise<StoreFileOutcome> {
  const config = deps.config();
  if (!config) return "LOCAL_ONLY";

  const registry = deps.registry();
  const info = await deps.reportInfo(input.reportId).catch(() => ({ branch: null, locationName: null }));
  const base = {
    storageKey: input.storageKey,
    category: input.category,
    reportId: input.reportId,
    mimeType: input.mimeType,
    fileSize: input.buffer.length,
    originalName: input.originalName ?? null,
    branch: info.branch,
    locationName: info.locationName,
  };

  try {
    const { fileId, folderId } = await uploadRecord(deps, config, base, input.buffer);
    const recorded = await registry.register({ ...base, driveFileId: fileId, driveFolderId: folderId, syncStatus: "SYNCED", localPath: null });
    if (!recorded) {
      // Without a registry row readers only look at the volume, so the local copy must stay and the Drive copy would be unreachable.
      await deps.discard(fileId).catch((e) =>
        console.warn(`[stored-files] Gagal membuang file Drive tanpa registry ${fileId}:`, (e as Error)?.message)
      );
      return "LOCAL_ONLY";
    }
    await moveIntoCache(deps, input.storageKey, input.localPath).catch(() => {});
    return "SYNCED";
  } catch (error) {
    console.warn(`[stored-files] ${input.storageKey} disimpan sementara di volume:`, (error as Error)?.message);
    await registry
      .register({ ...base, driveFileId: null, driveFolderId: null, syncStatus: "PENDING", localPath: input.localPath })
      .catch((e) => console.error("[stored-files] Gagal mencatat file tertunda:", (e as Error)?.message));
    return "PENDING";
  }
}

/**
 * Bytes of a registered file: cache, then Drive, then the volume path for files still pending.
 * Returns null for keys the registry does not know, so callers keep their legacy volume lookup.
 */
export async function readStoredFile(storageKey: string, deps: StoredFileDeps = defaultStoredFileDeps): Promise<Buffer | null> {
  // Without Drive, pending files are still at their original volume path, which callers read anyway.
  if (!deps.config()) return null;
  const record = await deps.registry().find(storageKey).catch(() => null);
  if (!record) return null;

  if (record.driveFileId) {
    const cached = cachePath(deps, storageKey);
    const fromCache = await fs.readFile(cached).catch(() => null);
    if (fromCache) {
      const now = new Date();
      await fs.utimes(cached, now, now).catch(() => {});
      return fromCache;
    }
    const buffer = await deps.download(record.driveFileId);
    await fs.mkdir(path.dirname(cached), { recursive: true }).catch(() => {});
    await fs.writeFile(cached, buffer).catch(() => {});
    await pruneCache(deps).catch(() => {});
    return buffer;
  }

  return record.localPath ? fs.readFile(record.localPath).catch(() => null) : null;
}

/** Uploads PENDING files left on the volume while Drive was unavailable. */
export async function syncPendingFiles(limit = 25, deps: StoredFileDeps = defaultStoredFileDeps): Promise<{ synced: number; failed: number }> {
  const config = deps.config();
  if (!config) return { synced: 0, failed: 0 };
  const registry = deps.registry();
  let synced = 0;
  let failed = 0;

  for (const record of await registry.listPending(limit)) {
    try {
      if (!record.localPath) throw new Error("File tertunda tidak punya salinan lokal");
      const buffer = await fs.readFile(record.localPath);
      const { fileId, folderId } = await uploadRecord(deps, config, record, buffer);
      await registry.markSynced(record.storageKey, fileId, folderId, null);
      await moveIntoCache(deps, record.storageKey, record.localPath).catch(() => {});
      synced++;
    } catch (error) {
      await registry.markFailed(record.storageKey, (error as Error)?.message ?? String(error), MAX_SYNC_ATTEMPTS).catch(() => {});
      failed++;
    }
  }
  return { synced, failed };
}
