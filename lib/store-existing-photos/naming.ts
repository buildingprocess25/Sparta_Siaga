import type { IncidentRecord } from "@/types/incident";

// STORE PHOTOS naming as uploaded (checked 3 Dec 2026): store folders are "<KODE>_<NAMA TOKO>",
// e.g. "KG13_RASUNA SAID 38", and files are "<n>_<Keterangan>.jpg", e.g. "1_Tampak Depan .jpg".
// Names differ from store to store, so the caption is whatever the file says, never a fixed template.

/** Shown when a store has no indexed photo yet; only 3 of 5 regionals are in STORE PHOTOS so far. */
export const EXISTING_PHOTOS_COMING_SOON = "Coming soon: foto existing toko ini sedang disiapkan di arsip STORE PHOTOS.";

export const MAX_EXISTING_PHOTOS = 12;

const IMAGE_EXTENSIONS = /\.(jpe?g|png|webp|heic|heif)$/i;

export function parseStoreFolderName(name: string): { code: string; storeName: string } | null {
  const trimmed = name.trim();
  const underscored = trimmed.match(/^([A-Za-z0-9]{2,12})\s*_\s*(.*)$/);
  if (underscored) return { code: underscored[1].toUpperCase(), storeName: underscored[2].trim() };
  // Some folders use a space instead ("B849 RJAWALI"). Only a 4-character code with a digit
  // counts, so plain words like "Folder tanpa nama" are not mistaken for a store.
  const spaced = trimmed.match(/^([A-Za-z0-9]{4})\s+(\S.*)$/);
  if (spaced && /\d/.test(spaced[1])) return { code: spaced[1].toUpperCase(), storeName: spaced[2].trim() };
  return null;
}

export function isExistingPhotoFile(name: string, mimeType?: string | null): boolean {
  return (mimeType ?? "").startsWith("image/") || IMAGE_EXTENSIONS.test(name.trim());
}

export function parseExistingPhotoFileName(name: string): { order: number; caption: string } {
  const base = name.trim().replace(/\.[A-Za-z0-9]{2,5}$/, "").replace(/\s+/g, " ").trim();
  const match = base.match(/^(\d{1,3})\s*[_.\-)]\s*(.+)$/);
  if (match) return { order: Number(match[1]), caption: match[2].replace(/_/g, " ").trim() };
  return { order: 999, caption: base.replace(/_/g, " ").trim() || "Foto existing" };
}

/** Store code whose existing photos belong to this report; null for DC and other facility reports. */
export function existingPhotoStoreCode(
  report: Pick<IncidentRecord, "locationKind" | "tkpType" | "locationCodeSnapshot" | "storeId">
): string | null {
  if (report.locationKind === "FACILITY") return null;
  if (report.tkpType && report.tkpType !== "toko") return null;
  // Store ids from the master carry a "SAT-" prefix (SAT-J910); the Drive folder uses the bare code.
  const code = (report.locationCodeSnapshot || report.storeId || "").trim().toUpperCase().replace(/^SAT-/, "");
  return /^[A-Z0-9]{2,12}$/.test(code) ? code : null;
}

/** "Foto 1 – Tampak Depan": the number comes from the file name when it has one. */
export function existingPhotoLabel(row: { sortOrder: number; caption: string }, index: number): string {
  const number = row.sortOrder < 999 ? row.sortOrder : index + 1;
  return `Foto ${number} – ${row.caption}`;
}
