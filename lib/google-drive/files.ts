import { Readable } from "node:stream";
import type { drive_v3 } from "googleapis";
import { getDriveClient } from "./client";

const FOLDER_MIME = "application/vnd.google-apps.folder";
const folderCache = new Map<string, Promise<string>>();

function escapeQuery(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

/** Finds or creates each folder in `segments` under `rootFolderId`; returns the last folder's id. */
export async function ensureDriveFolder(
  rootFolderId: string,
  segments: string[],
  drive: drive_v3.Drive = getDriveClient()
): Promise<string> {
  let parentId = rootFolderId;
  for (const segment of segments) {
    const cacheKey = `${parentId}/${segment}`;
    let pending = folderCache.get(cacheKey);
    if (!pending) {
      // Parallel uploads for one report share the lookup, so Drive never gets two folders with the same name.
      pending = findOrCreateFolder(parentId, segment, drive);
      folderCache.set(cacheKey, pending);
      pending.catch(() => folderCache.delete(cacheKey));
    }
    parentId = await pending;
  }
  return parentId;
}

async function findOrCreateFolder(parentId: string, segment: string, drive: drive_v3.Drive): Promise<string> {
  const found = await drive.files.list({
    q: `'${escapeQuery(parentId)}' in parents and name = '${escapeQuery(segment)}' and mimeType = '${FOLDER_MIME}' and trashed = false`,
    fields: "files(id)",
    pageSize: 1,
    supportsAllDrives: true,
    includeItemsFromAllDrives: true,
  });
  let folderId = found.data.files?.[0]?.id ?? null;
  if (!folderId) {
    const created = await drive.files.create({
      requestBody: { name: segment, mimeType: FOLDER_MIME, parents: [parentId] },
      fields: "id",
      supportsAllDrives: true,
    });
    folderId = created.data.id ?? null;
  }
  if (!folderId) throw new Error(`Google Drive did not return a folder id for "${segment}"`);
  return folderId;
}

export async function uploadDriveFile(
  params: { folderId: string; name: string; mimeType: string; buffer: Buffer },
  drive: drive_v3.Drive = getDriveClient()
): Promise<{ fileId: string; size: number }> {
  const created = await drive.files.create({
    requestBody: { name: params.name, parents: [params.folderId], mimeType: params.mimeType },
    media: { mimeType: params.mimeType, body: Readable.from(params.buffer) },
    fields: "id,size",
    supportsAllDrives: true,
  });
  const fileId = created.data.id;
  if (!fileId) throw new Error("Google Drive did not return a file id");
  return { fileId, size: Number(created.data.size ?? params.buffer.length) };
}

/** Moves a file to the Drive trash (recoverable for 30 days) instead of deleting it permanently. */
export async function trashDriveFile(fileId: string, drive: drive_v3.Drive = getDriveClient()): Promise<void> {
  await drive.files.update({ fileId, requestBody: { trashed: true }, supportsAllDrives: true });
}

export async function downloadDriveFile(fileId: string, drive: drive_v3.Drive = getDriveClient()): Promise<Buffer> {
  const res = await drive.files.get(
    { fileId, alt: "media", supportsAllDrives: true },
    { responseType: "arraybuffer" }
  );
  return Buffer.from(res.data as ArrayBuffer);
}

export interface DriveChild {
  id: string;
  name: string;
  mimeType: string;
  size: number | null;
  modifiedTime: string | null;
  isFolder: boolean;
}

/** Lists every non-trashed child of a folder (all pages). Read-only. */
export async function listDriveChildren(folderId: string, drive: drive_v3.Drive = getDriveClient()): Promise<DriveChild[]> {
  const children: DriveChild[] = [];
  let pageToken: string | undefined;
  do {
    const res = await drive.files.list({
      q: `'${escapeQuery(folderId)}' in parents and trashed = false`,
      fields: "nextPageToken, files(id, name, mimeType, size, modifiedTime)",
      pageSize: 1000,
      pageToken,
      supportsAllDrives: true,
      includeItemsFromAllDrives: true,
    });
    for (const f of res.data.files ?? []) {
      if (!f.id || !f.name) continue;
      children.push({
        id: f.id,
        name: f.name,
        mimeType: f.mimeType ?? "",
        size: f.size ? Number(f.size) : null,
        modifiedTime: f.modifiedTime ?? null,
        isFolder: f.mimeType === FOLDER_MIME,
      });
    }
    pageToken = res.data.nextPageToken ?? undefined;
  } while (pageToken);
  return children;
}
