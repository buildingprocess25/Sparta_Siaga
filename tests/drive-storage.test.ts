import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { getDriveConfig } from "../lib/google-drive/client";
import { sanitizeDriveSegment, storedFileFolderSegments, finalPdfFileName } from "../lib/google-drive/folder-policy";
import { ensureDriveFolder } from "../lib/google-drive/files";
import type { drive_v3 } from "googleapis";
import type { StoredFileRecord, StoredFileRegistry } from "../lib/storage/stored-file-registry";
import { readStoredFile, storeFile, syncPendingFiles, type StoredFileDeps } from "../lib/storage/stored-file-service";

function memoryRegistry(): StoredFileRegistry & { rows: Map<string, StoredFileRecord> } {
  const rows = new Map<string, StoredFileRecord>();
  return {
    rows,
    async register(record) {
      rows.set(record.storageKey, { ...record, syncAttempts: 0, lastError: null });
      return true;
    },
    async find(key) {
      return rows.get(key) ?? null;
    },
    async listPending(limit) {
      return [...rows.values()].filter((r) => r.syncStatus === "PENDING").slice(0, limit);
    },
    async markSynced(key, driveFileId, driveFolderId, keepLocalPath) {
      const row = rows.get(key)!;
      rows.set(key, { ...row, driveFileId, driveFolderId, syncStatus: "SYNCED", localPath: keepLocalPath });
    },
    async markFailed(key, error, maxAttempts) {
      const row = rows.get(key)!;
      const attempts = row.syncAttempts + 1;
      rows.set(key, { ...row, syncAttempts: attempts, lastError: error, syncStatus: attempts >= maxAttempts ? "FAILED" : "PENDING" });
    },
  };
}

async function setup(overrides: Partial<StoredFileDeps> = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "siaga-drive-"));
  const registry = memoryRegistry();
  const driveFiles = new Map<string, Buffer>();
  const folders: string[][] = [];
  const deps: StoredFileDeps = {
    config: () => ({ rootFolderId: "root-test" }),
    registry: () => registry,
    ensureFolder: async (_root, segments) => {
      folders.push(segments);
      return "folder-" + segments.join("/");
    },
    upload: async ({ name, buffer }) => {
      const id = "drive-" + name;
      driveFiles.set(id, buffer);
      return { fileId: id, size: buffer.length };
    },
    download: async (id) => {
      const file = driveFiles.get(id);
      if (!file) throw new Error("not found");
      return file;
    },
    discard: async (id) => {
      driveFiles.delete(id);
    },
    reportInfo: async () => ({ branch: "Bandung", locationName: "Toko A/B" }),
    cacheDir: () => path.join(dir, ".drive-cache"),
    ...overrides,
  };
  const write = async (name: string, content: string) => {
    const p = path.join(dir, name);
    await fs.writeFile(p, content);
    return { localPath: p, buffer: Buffer.from(content) };
  };
  return { dir, registry, driveFiles, folders, deps, write };
}

const exists = (p: string) => fs.access(p).then(() => true, () => false);

test("synced upload moves the local copy into the cache and reads back from it", async () => {
  const { registry, deps, write, folders } = await setup();
  const { localPath, buffer } = await write("wm_LAP-1_1_a.jpg", "photo-bytes");

  const outcome = await storeFile({ category: "inspection", storageKey: "wm_LAP-1_1_a.jpg", reportId: "LAP-1", buffer, mimeType: "image/jpeg", localPath }, deps);

  assert.equal(outcome, "SYNCED");
  assert.equal(registry.rows.get("wm_LAP-1_1_a.jpg")?.syncStatus, "SYNCED");
  assert.equal(await exists(localPath), false, "local copy leaves the volume after a verified upload");
  assert.deepEqual(folders[0], ["BANDUNG", "SIAGA", "LAP-1 - Toko A-B", "01 Pemeriksaan"]);
  assert.equal((await readStoredFile("wm_LAP-1_1_a.jpg", deps))?.toString(), "photo-bytes");
});

test("upload without a registry row (table missing) trashes the Drive copy and keeps the local file", async () => {
  const discarded: string[] = [];
  const ctx = await setup({
    discard: async (fileId) => {
      discarded.push(fileId);
    },
  });
  ctx.registry.register = async () => false;
  const { localPath, buffer } = await ctx.write("doc_LAP-9_ceklis.pdf", "ceklis-bytes");

  const outcome = await storeFile({ category: "milestone", storageKey: "doc_LAP-9_ceklis.pdf", reportId: "LAP-9", buffer, mimeType: "application/pdf", localPath }, ctx.deps);

  assert.equal(outcome, "LOCAL_ONLY");
  assert.deepEqual(discarded, ["drive-doc_LAP-9_ceklis.pdf"], "an unregistered Drive file can never be read back");
  assert.equal(await exists(localPath), true, "the volume copy is the only one readers can find");
});

test("synced file missing from the cache is downloaded from Drive", async () => {
  const { deps, write } = await setup();
  const { localPath, buffer } = await write("doc_LAP-2_x.pdf", "pdf-bytes");
  await storeFile({ category: "milestone", storageKey: "doc_LAP-2_x.pdf", reportId: "LAP-2", buffer, mimeType: "application/pdf", localPath }, deps);
  await fs.rm(deps.cacheDir(), { recursive: true, force: true });

  assert.equal((await readStoredFile("doc_LAP-2_x.pdf", deps))?.toString(), "pdf-bytes");
});

test("size mismatch keeps the local copy, queues the file as PENDING and trashes the partial Drive copy", async () => {
  const discarded: string[] = [];
  const { registry, deps, write } = await setup({
    upload: async () => ({ fileId: "drive-short", size: 3 }),
    discard: async (fileId) => {
      discarded.push(fileId);
    },
  });
  const { localPath, buffer } = await write("wm_LAP-3_1_a.jpg", "full-photo");

  const outcome = await storeFile({ category: "progress", storageKey: "wm_LAP-3_1_a.jpg", reportId: "LAP-3", buffer, mimeType: "image/jpeg", localPath }, deps);

  assert.equal(outcome, "PENDING");
  assert.deepEqual(discarded, ["drive-short"], "the incomplete Drive file must not stay behind unregistered");
  assert.equal(await exists(localPath), true);
  assert.equal(registry.rows.get("wm_LAP-3_1_a.jpg")?.localPath, localPath);
  assert.equal((await readStoredFile("wm_LAP-3_1_a.jpg", deps))?.toString(), "full-photo", "pending file still readable from the volume");
});

test("Drive failure queues the file and the sync step uploads it later", async () => {
  let driveUp = false;
  const ctx = await setup();
  const realUpload = ctx.deps.upload;
  ctx.deps.upload = async (p) => {
    if (!driveUp) throw new Error("Drive tidak tersedia");
    return realUpload(p);
  };
  const { localPath, buffer } = await ctx.write("LAP-4_bukti.png", "evidence");

  assert.equal(
    await storeFile({ category: "readiness", storageKey: "LAP-4_bukti.png", reportId: "LAP-4", buffer, mimeType: "image/png", localPath }, ctx.deps),
    "PENDING"
  );
  assert.deepEqual(await syncPendingFiles(25, ctx.deps), { synced: 0, failed: 1 });
  assert.equal(ctx.registry.rows.get("LAP-4_bukti.png")?.syncAttempts, 1);

  driveUp = true;
  assert.deepEqual(await syncPendingFiles(25, ctx.deps), { synced: 1, failed: 0 });
  assert.equal(ctx.registry.rows.get("LAP-4_bukti.png")?.syncStatus, "SYNCED");
  assert.equal(await exists(localPath), false);
});

test("legacy keys unknown to the registry return null so callers read the volume", async () => {
  const { deps } = await setup();
  assert.equal(await readStoredFile("wm_OLD_1_a.jpg", deps), null);
});

test("without Drive config files stay local and nothing is registered", async () => {
  const { registry, deps, write } = await setup({ config: () => null });
  const { localPath, buffer } = await write("wm_LAP-5_1_a.jpg", "x");

  assert.equal(await storeFile({ category: "inspection", storageKey: "wm_LAP-5_1_a.jpg", reportId: "LAP-5", buffer, mimeType: "image/jpeg", localPath }, deps), "LOCAL_ONLY");
  assert.equal(registry.rows.size, 0);
  assert.equal(await exists(localPath), true);
  assert.equal(await readStoredFile("wm_LAP-5_1_a.jpg", deps), null);
});

test("dummy environment never uses the actual Drive root", () => {
  const keys = ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REFRESH_TOKEN", "GOOGLE_DRIVE_ROOT_FOLDER_ID", "GOOGLE_DRIVE_ROOT_FOLDER_ID_DUMMY", "SPARTA_ENVIRONMENT"];
  const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  try {
    Object.assign(process.env, {
      GOOGLE_CLIENT_ID: "id",
      GOOGLE_CLIENT_SECRET: "secret",
      GOOGLE_REFRESH_TOKEN: "token",
      GOOGLE_DRIVE_ROOT_FOLDER_ID: "actual-root",
      SPARTA_ENVIRONMENT: "dummy",
    });
    delete process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID_DUMMY;
    assert.equal(getDriveConfig(), null, "dummy without its own root stays local");

    process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID_DUMMY = "actual-root";
    assert.equal(getDriveConfig(), null, "dummy root equal to the actual root is refused");

    process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID_DUMMY = "dummy-root";
    assert.deepEqual(getDriveConfig(), { rootFolderId: "dummy-root" });
  } finally {
    for (const k of keys) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  }
});

test("folder segments are sanitized and the final PDF sits in the report folder", () => {
  assert.equal(sanitizeDriveSegment("  a/b\\c   d "), "a-b-c d");
  assert.equal(sanitizeDriveSegment(""), "-");
  assert.deepEqual(storedFileFolderSegments("final_pdf", { branch: null, reportId: "LAP/9", locationName: null }), ["-", "SIAGA", "LAP-9"]);
  assert.equal(finalPdfFileName("LAP-9"), "LAP-9 - Laporan Final.pdf");
});

test("parallel uploads to the same report create each folder only once", async () => {
  const existing = new Map<string, string>();
  let creates = 0;
  const drive = {
    files: {
      list: async ({ q }: { q: string }) => {
        const [, parent, name] = q.match(/^'([^']+)' in parents and name = '([^']+)'/) ?? [];
        await new Promise((r) => setTimeout(r, 5));
        const id = existing.get(`${parent}/${name}`);
        return { data: { files: id ? [{ id }] : [] } };
      },
      create: async ({ requestBody }: { requestBody: { name: string; parents: string[] } }) => {
        await new Promise((r) => setTimeout(r, 5));
        creates++;
        const id = `id-${creates}`;
        existing.set(`${requestBody.parents[0]}/${requestBody.name}`, id);
        return { data: { id } };
      },
    },
  } as unknown as drive_v3.Drive;

  const segments = ["BANDUNG", "SIAGA", "LAP-1 - Toko A", "03 Progres"];
  const ids = await Promise.all([1, 2, 3].map(() => ensureDriveFolder("root-parallel", segments, drive)));
  assert.equal(creates, segments.length);
  assert.equal(new Set(ids).size, 1);
});
