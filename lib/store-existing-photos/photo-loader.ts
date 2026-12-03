import fs from "fs/promises";
import path from "path";
import sharp from "sharp";
import type { IncidentRecord } from "@/types/incident";
import { getDriveConfig } from "@/lib/google-drive/client";
import { downloadDriveFile } from "@/lib/google-drive/files";
import { getPrivateStoragePaths } from "@/lib/storage-config";
import type { ReportPdfPhoto } from "@/lib/pdf/report-layout";
import { EXISTING_PHOTOS_COMING_SOON, existingPhotoLabel, existingPhotoStoreCode } from "./naming";
import { listExistingPhotos, type ExistingPhotoRow } from "./repository";

// Originals stay in Drive. A resized JPEG is kept on the volume so a report opened again
// (web or PDF) does not download the same multi-megabyte photo every time.
const MAX_EDGE = 1600;

export interface ExistingPhotoDeps {
  driveEnabled: () => boolean;
  download: (fileId: string) => Promise<Buffer>;
  cacheDir: () => string;
}

export const defaultExistingPhotoDeps: ExistingPhotoDeps = {
  driveEnabled: () => getDriveConfig() !== null,
  download: (fileId) => downloadDriveFile(fileId),
  cacheDir: () => path.join(getPrivateStoragePaths().root, ".existing-photo-cache"),
};

/** Resized JPEG of one indexed photo, or null when Drive is not available or the file is gone. */
export async function loadExistingPhoto(
  row: Pick<ExistingPhotoRow, "driveFileId">,
  deps: ExistingPhotoDeps = defaultExistingPhotoDeps
): Promise<Buffer | null> {
  const cacheFile = path.join(deps.cacheDir(), `${row.driveFileId.replace(/[^a-zA-Z0-9_-]/g, "_")}.jpg`);
  const cached = await fs.readFile(cacheFile).catch(() => null);
  if (cached) return cached;
  if (!deps.driveEnabled()) return null;
  try {
    const original = await deps.download(row.driveFileId);
    const resized = await sharp(original)
      .rotate()
      .resize(MAX_EDGE, MAX_EDGE, { fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 80 })
      .toBuffer();
    await fs.mkdir(deps.cacheDir(), { recursive: true });
    await fs.writeFile(cacheFile, resized);
    return resized;
  } catch (err) {
    console.warn(`[existing-photo] gagal memuat ${row.driveFileId}: ${(err as Error).message}`);
    return null;
  }
}

export interface ExistingPhotoBlock {
  title: string;
  photos: ReportPdfPhoto[];
  emptyText: string;
}

/**
 * Existing photos of the report's store for every PDF. Null for DC/facility reports, which have no
 * store photo folder. A store without indexed photos still gets the section with a short note.
 */
export async function loadExistingPhotosForPdf(
  report: IncidentRecord,
  deps: ExistingPhotoDeps = defaultExistingPhotoDeps,
  list: (code: string) => Promise<ExistingPhotoRow[]> = (code) => listExistingPhotos(code)
): Promise<ExistingPhotoBlock | null> {
  const code = existingPhotoStoreCode(report);
  if (!code) return null;
  const block: ExistingPhotoBlock = {
    title: `Foto Existing Toko (${code})`,
    photos: [],
    emptyText: EXISTING_PHOTOS_COMING_SOON,
  };
  let rows: ExistingPhotoRow[];
  try {
    rows = await list(code);
  } catch (err) {
    console.warn(`[existing-photo] daftar foto ${code} gagal dibaca: ${(err as Error).message}`);
    block.emptyText = "Foto existing toko tidak dapat dimuat saat PDF dibuat.";
    return block;
  }
  for (const [idx, row] of rows.entries()) {
    const buffer = await loadExistingPhoto(row, deps);
    block.photos.push({
      buffer,
      label: existingPhotoLabel(row, idx),
      subtitle: `Arsip STORE PHOTOS · ${row.storeFolderName}`,
      ...(buffer ? {} : { failReason: "Foto existing tidak dapat dimuat dari Google Drive" }),
    });
  }
  return block;
}
