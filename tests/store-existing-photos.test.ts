import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import type { DriveChild } from "../lib/google-drive/files";
import type { IncidentRecord } from "../types/incident";
import {
  existingPhotoLabel,
  existingPhotoStoreCode,
  parseExistingPhotoFileName,
  parseStoreFolderName,
} from "../lib/store-existing-photos/naming";
import { indexStorePhotos } from "../lib/store-existing-photos/index-service";
import type { ExistingPhotoRow } from "../lib/store-existing-photos/repository";
import { loadExistingPhotosForPdf, type ExistingPhotoDeps } from "../lib/store-existing-photos/photo-loader";
import { generateInitialReportPdf } from "../lib/pdf-generator";

const folder = (id: string, name: string): DriveChild => ({ id, name, mimeType: "application/vnd.google-apps.folder", size: null, modifiedTime: null, isFolder: true });
const file = (id: string, name: string, mimeType = "image/jpeg"): DriveChild => ({ id, name, mimeType, size: 1000, modifiedTime: "2026-12-01T00:00:00Z", isFolder: false });

test("folder and file names follow the STORE PHOTOS naming", () => {
  assert.deepEqual(parseStoreFolderName("KG13_RASUNA SAID 38"), { code: "KG13", storeName: "RASUNA SAID 38" });
  assert.deepEqual(parseStoreFolderName("j910_ANGKE JAYA 3"), { code: "J910", storeName: "ANGKE JAYA 3" });
  assert.equal(parseStoreFolderName("CIKOKOL"), null);
  // Some folders use a space instead of the underscore (seen in Regional 2/BANDUNG).
  assert.deepEqual(parseStoreFolderName("B849 RJAWALI"), { code: "B849", storeName: "RJAWALI" });
  assert.deepEqual(parseStoreFolderName("Jb03 Cikuda wanaherang"), { code: "JB03", storeName: "Cikuda wanaherang" });
  assert.equal(parseStoreFolderName("Folder tanpa nama"), null);
  assert.equal(parseStoreFolderName("1_tampak depan"), null);
  assert.equal(parseStoreFolderName("Ko"), null);

  assert.deepEqual(parseExistingPhotoFileName("1_Tampak Depan .jpg"), { order: 1, caption: "Tampak Depan" });
  assert.deepEqual(parseExistingPhotoFileName("4_Area sales Dari Kasir.JPG"), { order: 4, caption: "Area sales Dari Kasir" });
  assert.deepEqual(parseExistingPhotoFileName("IMG_2031.jpeg"), { order: 999, caption: "IMG 2031" });

  assert.equal(existingPhotoLabel({ sortOrder: 1, caption: "Tampak Depan" }, 0), "Foto 1 – Tampak Depan");
  assert.equal(existingPhotoLabel({ sortOrder: 999, caption: "IMG 2031" }, 6), "Foto 7 – IMG 2031");
});

test("store code comes from the report's store, never from a facility", () => {
  assert.equal(existingPhotoStoreCode({ storeId: "SAT-J910", tkpType: "toko" }), "J910");
  assert.equal(existingPhotoStoreCode({ storeId: "x", locationCodeSnapshot: "kg13", locationKind: "STORE" }), "KG13");
  assert.equal(existingPhotoStoreCode({ storeId: "DC-BDG", tkpType: "dc" }), null);
  assert.equal(existingPhotoStoreCode({ storeId: "G001", locationKind: "FACILITY" }), null);
  assert.equal(existingPhotoStoreCode({ storeId: "" }), null);
});

test("index walks Regional/Cabang/Toko and saves one set per store code", async () => {
  const tree: Record<string, DriveChild[]> = {
    root: [folder("r1", "Regional 1"), folder("r2", "Regional 2")],
    r1: [folder("b1", "CIKOKOL")],
    r2: [folder("b2", "BANDUNG")],
    b1: [folder("s1", "KG13_RASUNA SAID 38"), folder("s2", "CATATAN"), folder("s3", "J630_LONTAR RAYA")],
    b2: [folder("s4", "T100_BANDUNG")],
    s1: [file("f1", "1_Tampak Depan .jpg"), file("f2", "8_Area Toilet .jpg"), file("f3", "catatan.pdf", "application/pdf"), folder("sub", "9_Gudang")],
    sub: [file("f4", "1_Rak .jpg")],
    s2: [],
    s3: [],
    s4: [file("f5", "1_Tampak Depan.jpg")],
  };
  const saved = new Map<string, ExistingPhotoRow[]>();
  const deps = {
    listChildren: async (id: string) => tree[id] ?? [],
    saveStore: async (code: string, rows: ExistingPhotoRow[]) => void saved.set(code, rows),
    knownStoreCodes: async () => new Set(["KG13", "J630"]),
  };

  const dry = await indexStorePhotos({ rootFolderId: "root", regional: "regional 1", dryRun: true }, deps);
  assert.deepEqual(dry.regionals, ["Regional 1"]);
  assert.equal(dry.storeFolders, 3);
  assert.equal(dry.storesWithPhotos, 1);
  assert.equal(dry.photos, 3);
  assert.deepEqual(dry.unparsedFolders, ["Regional 1/CIKOKOL/CATATAN"]);
  assert.equal(saved.size, 0, "dry run writes nothing");

  const applied = await indexStorePhotos({ rootFolderId: "root", dryRun: false }, deps);
  assert.deepEqual(applied.codesNotInMaster, ["T100"]);
  const kg13 = saved.get("KG13") ?? [];
  assert.deepEqual(kg13.map((r) => r.caption).sort(), ["Gudang - Rak", "Area Toilet", "Tampak Depan"].sort());
  assert.ok(kg13.every((r) => r.branchFolder === "CIKOKOL" && r.storeFolderName === "KG13_RASUNA SAID 38"));
  assert.deepEqual(saved.get("J630"), [], "an empty folder clears rows from an earlier run");
});

test("a store code in two folders keeps only the folder with more photos", async () => {
  const tree: Record<string, DriveChild[]> = {
    root: [folder("r2", "Regional 2")],
    r2: [folder("b2", "BANDUNG")],
    b2: [folder("old", "V879_TALAGA KULON"), folder("new", "V879_TALAGA KULON FRC"), folder("sp", "B849 RJAWALI")],
    old: [file("o1", "1_Tampak Depan.jpg")],
    new: [file("n1", "1_Tampak Depan.jpg"), file("n2", "2_Area Sales.jpg")],
    sp: [file("p1", "1_Tampak Depan.jpg")],
  };
  const saved = new Map<string, ExistingPhotoRow[]>();
  const result = await indexStorePhotos(
    { rootFolderId: "root", dryRun: false },
    {
      listChildren: async (id: string) => tree[id] ?? [],
      saveStore: async (code: string, rows: ExistingPhotoRow[]) => void saved.set(code, rows),
      knownStoreCodes: async () => new Set(["V879", "B849"]),
    }
  );
  assert.deepEqual((saved.get("V879") ?? []).map((r) => r.driveFileId).sort(), ["n1", "n2"]);
  assert.equal(result.photos, 3, "the skipped folder's photos are not counted");
  assert.equal(result.duplicateCodes.length, 1);
  assert.ok(result.duplicateCodes[0].includes("dipakai: Regional 2/BANDUNG/V879_TALAGA KULON FRC"), result.duplicateCodes[0]);
  assert.deepEqual((saved.get("B849") ?? []).map((r) => r.driveFileId), ["p1"]);
});

test("PDF block holds the store's photos with Drive captions, cached after the first download", async () => {
  const cacheDir = await fs.mkdtemp(path.join(os.tmpdir(), "existing-photo-"));
  const jpeg = await sharp({ create: { width: 40, height: 30, channels: 3, background: "#cc3333" } }).jpeg().toBuffer();
  let downloads = 0;
  const deps: ExistingPhotoDeps = {
    driveEnabled: () => true,
    download: async () => { downloads++; return jpeg; },
    cacheDir: () => cacheDir,
  };
  const row = (id: string, order: number, caption: string): ExistingPhotoRow => ({
    driveFileId: id, storeCode: "KG13", storeFolderName: "KG13_RASUNA SAID 38", regionalFolder: "Regional 1",
    branchFolder: "CIKOKOL", fileName: `${order}_${caption}.jpg`, caption, sortOrder: order, mimeType: "image/jpeg",
    fileSize: 1000, driveModifiedAt: null,
  });
  const report = { id: "INC-EX-1", storeId: "SAT-KG13", tkpType: "toko" } as IncidentRecord;
  const list = async () => [row("fileAAAAAAAA1", 1, "Tampak Depan"), row("fileAAAAAAAA2", 8, "Area Toilet")];

  const block = await loadExistingPhotosForPdf(report, deps, list);
  assert.ok(block);
  assert.equal(block.title, "Foto Existing Toko (KG13)");
  assert.deepEqual(block.photos.map((p) => p.label), ["Foto 1 – Tampak Depan", "Foto 8 – Area Toilet"]);
  assert.ok(block.photos.every((p) => p.buffer));
  await loadExistingPhotosForPdf(report, deps, list);
  assert.equal(downloads, 2, "second load comes from the cache");

  const offline = await loadExistingPhotosForPdf(report, { ...deps, driveEnabled: () => false, cacheDir: () => path.join(cacheDir, "none") }, list);
  assert.ok(offline?.photos.every((p) => p.buffer === null && p.failReason));

  const empty = await loadExistingPhotosForPdf(report, deps, async () => []);
  assert.equal(empty?.photos.length, 0);
  assert.match(empty?.emptyText ?? "", /^Coming soon/);

  assert.equal(await loadExistingPhotosForPdf({ ...report, tkpType: "dc" } as IncidentRecord, deps, list), null);

  const base = {
    id: "INC-EX-1", date: "2026-12-03", disasterType: "earthquake", storeId: "SAT-KG13", storeName: "RASUNA SAID 38",
    branch: "CIKOKOL", locationCity: "Jakarta", status: "pending_confirmation", progress: 0, timeline: [],
  } as unknown as IncidentRecord;
  const withPhotos = await generateInitialReportPdf(base, [], block);
  const withNote = await generateInitialReportPdf(base, [], empty);
  const without = await generateInitialReportPdf(base, [], null);
  assert.ok(withPhotos.subarray(0, 4).toString() === "%PDF");
  assert.ok(withPhotos.length > without.length && withNote.length > without.length);
  await fs.rm(cacheDir, { recursive: true, force: true });
});
