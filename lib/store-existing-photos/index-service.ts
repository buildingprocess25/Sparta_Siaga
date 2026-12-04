import type { DriveChild } from "@/lib/google-drive/files";
import { isExistingPhotoFile, parseExistingPhotoFileName, parseStoreFolderName } from "./naming";
import type { ExistingPhotoRow } from "./repository";

export interface IndexStorePhotosDeps {
  listChildren: (folderId: string) => Promise<DriveChild[]>;
  /** Persists one store's photos; not called on a dry run. */
  saveStore: (storeCode: string, rows: ExistingPhotoRow[]) => Promise<void>;
  /** Store codes known to the SIAGA store master, to report folders that match no store. */
  knownStoreCodes: () => Promise<Set<string>>;
  log?: (line: string) => void;
}

export interface IndexStorePhotosOptions {
  rootFolderId: string;
  /** Only index regional folders whose name matches (case-insensitive), e.g. "Regional 1". */
  regional?: string | null;
  dryRun: boolean;
  concurrency?: number;
}

export interface IndexStorePhotosResult {
  regionals: string[];
  storeFolders: number;
  storesWithPhotos: number;
  photos: number;
  unparsedFolders: string[];
  duplicateCodes: string[];
  codesNotInMaster: string[];
  failedFolders: string[];
}

interface StoreFolder {
  regional: string;
  branch: string;
  folder: DriveChild;
}

async function runPool<T>(items: T[], size: number, worker: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const runners = Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) {
      const item = items[next++];
      await worker(item);
    }
  });
  await Promise.all(runners);
}

/**
 * Walks STORE PHOTOS / <Regional> / <Cabang> / <KODE>_<NAMA> and indexes the image files of every store
 * folder (plus one level of subfolders, whose name is prefixed to the caption). Read-only on Drive.
 */
export async function indexStorePhotos(opts: IndexStorePhotosOptions, deps: IndexStorePhotosDeps): Promise<IndexStorePhotosResult> {
  const log = deps.log ?? (() => undefined);
  const result: IndexStorePhotosResult = {
    regionals: [], storeFolders: 0, storesWithPhotos: 0, photos: 0,
    unparsedFolders: [], duplicateCodes: [], codesNotInMaster: [], failedFolders: [],
  };

  const regionals = (await deps.listChildren(opts.rootFolderId))
    .filter((c) => c.isFolder)
    .filter((c) => !opts.regional || c.name.trim().toLowerCase() === opts.regional.trim().toLowerCase());
  result.regionals = regionals.map((r) => r.name);

  const storeFolders: StoreFolder[] = [];
  for (const regional of regionals) {
    for (const branch of (await deps.listChildren(regional.id)).filter((c) => c.isFolder)) {
      for (const folder of (await deps.listChildren(branch.id)).filter((c) => c.isFolder)) {
        storeFolders.push({ regional: regional.name, branch: branch.name, folder });
      }
    }
    log(`${regional.name}: ${storeFolders.length} folder toko terkumpul`);
  }
  result.storeFolders = storeFolders.length;

  const candidatesByCode = new Map<string, Array<{ path: string; rows: ExistingPhotoRow[] }>>();

  await runPool(storeFolders, opts.concurrency ?? 6, async ({ regional, branch, folder }) => {
    const parsed = parseStoreFolderName(folder.name);
    const path = `${regional}/${branch}/${folder.name}`;
    if (!parsed) {
      result.unparsedFolders.push(path);
      return;
    }
    let rows: ExistingPhotoRow[];
    try {
      rows = [];
      const toRow = (file: DriveChild, prefix: string | null): ExistingPhotoRow => {
        const { order, caption } = parseExistingPhotoFileName(file.name);
        return {
          driveFileId: file.id, storeCode: parsed.code, storeFolderName: folder.name,
          regionalFolder: regional, branchFolder: branch, fileName: file.name,
          caption: prefix ? `${prefix} - ${caption}` : caption, sortOrder: order,
          mimeType: file.mimeType || "image/jpeg", fileSize: file.size, driveModifiedAt: file.modifiedTime,
        };
      };
      for (const child of await deps.listChildren(folder.id)) {
        if (child.isFolder) {
          const prefix = parseExistingPhotoFileName(child.name).caption;
          for (const nested of await deps.listChildren(child.id)) {
            if (!nested.isFolder && isExistingPhotoFile(nested.name, nested.mimeType)) rows.push(toRow(nested, prefix));
          }
        } else if (isExistingPhotoFile(child.name, child.mimeType)) {
          rows.push(toRow(child, null));
        }
      }
    } catch (err) {
      result.failedFolders.push(`${path}: ${(err as Error).message}`);
      return;
    }
    candidatesByCode.set(parsed.code, [...(candidatesByCode.get(parsed.code) ?? []), { path, rows }]);
  });

  // A store code in two folders (renamed store, old folder left behind) keeps one folder, not both,
  // so the same view is not shown twice: the one with more photos, then the most recently changed.
  const byCode = new Map<string, ExistingPhotoRow[]>();
  for (const [code, candidates] of candidatesByCode) {
    const newest = (rows: ExistingPhotoRow[]) => rows.reduce((max, r) => (r.driveModifiedAt && r.driveModifiedAt > max ? r.driveModifiedAt : max), "");
    const ranked = [...candidates].sort(
      (a, b) => b.rows.length - a.rows.length || newest(b.rows).localeCompare(newest(a.rows)) || a.path.localeCompare(b.path)
    );
    byCode.set(code, ranked[0].rows);
    if (ranked.length > 1) {
      const all = candidates.map((c) => c.path).sort().join(" | ");
      result.duplicateCodes.push(`${code} (${all}; dipakai: ${ranked[0].path})`);
    }
  }
  result.duplicateCodes.sort();
  const known = await deps.knownStoreCodes();
  for (const [code, rows] of byCode) {
    if (known.size > 0 && !known.has(code)) result.codesNotInMaster.push(code);
    if (rows.length > 0) {
      result.storesWithPhotos++;
      result.photos += rows.length;
    }
    // An empty folder still clears rows left from an earlier run.
    if (!opts.dryRun) await deps.saveStore(code, rows);
  }
  result.codesNotInMaster.sort();
  result.unparsedFolders.sort();
  return result;
}
