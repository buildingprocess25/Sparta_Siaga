// Folder layout under the Drive root, which other SPARTA modules share:
//   <CABANG>/SIAGA/<No. Laporan> - <Nama Lokasi>/<category folder>/<file>
// Each module keeps its own folder inside the branch folder (Engineering, PJUM Sparta-Maintenance, ...).
// The final PDF sits directly in the report folder.

export type StoredFileCategory = "inspection" | "readiness" | "progress" | "milestone" | "final_pdf";

export const MODULE_FOLDER = "SIAGA";

const CATEGORY_FOLDERS: Record<Exclude<StoredFileCategory, "final_pdf">, string> = {
  inspection: "01 Pemeriksaan",
  readiness: "02 Kesiapan Kerja",
  progress: "03 Progres",
  milestone: "04 Milestone",
};

/** Drive folder names cannot carry path separators; empty values become "-". */
export function sanitizeDriveSegment(value: string | null | undefined): string {
  const cleaned = (value ?? "").replace(/[\\/]/g, "-").replace(/\s+/g, " ").trim();
  return cleaned || "-";
}

export function reportFolderSegments(input: { branch?: string | null; reportId: string; locationName?: string | null }): string[] {
  const branch = sanitizeDriveSegment(input.branch).toUpperCase();
  const report = sanitizeDriveSegment(input.reportId);
  const location = input.locationName?.trim() ? ` - ${sanitizeDriveSegment(input.locationName)}` : "";
  return [branch, MODULE_FOLDER, `${report}${location}`];
}

/** Folder segments for one stored file, relative to the Drive root. */
export function storedFileFolderSegments(
  category: StoredFileCategory,
  report: { branch?: string | null; reportId: string; locationName?: string | null }
): string[] {
  const base = reportFolderSegments(report);
  return category === "final_pdf" ? base : [...base, CATEGORY_FOLDERS[category]];
}

export function finalPdfFileName(reportId: string): string {
  return `${sanitizeDriveSegment(reportId)} - Laporan Final.pdf`;
}
