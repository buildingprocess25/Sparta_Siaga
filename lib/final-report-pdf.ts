import { loadExistingPhotosForPdf } from "@/lib/store-existing-photos/photo-loader";
import fs from "fs/promises";
import path from "path";
import type { IncidentRecord, MilestoneRecord } from "@/types/incident";
import { getMilestones } from "@/lib/milestone-service";
import { getMilestoneDocumentFile } from "@/lib/milestone-storage";
import { getInspectionPhotoFile } from "@/lib/inspection-storage";
import { generateFinalReportPdf, type ReportPdfPhoto } from "@/lib/pdf-generator";
import { getPrivateStoragePaths } from "@/lib/storage-config";
import { finalPdfFileName } from "@/lib/google-drive/folder-policy";
import { storeFile, type StoreFileOutcome } from "@/lib/storage/stored-file-service";

const MISSING = "Foto tidak ditemukan di penyimpanan";

/** Field, inspection and milestone photos for the final report, in the order they happened. */
export async function collectFinalReportPhotos(report: IncidentRecord, milestones: MilestoneRecord[]): Promise<ReportPdfPhoto[]> {
  const id = report.id;
  const prefix = "/api/incidents/" + encodeURIComponent(id) + "/inspection/evidence/";
  const photos: ReportPdfPhoto[] = [];
  const seen = new Set<string>();

  const addInspectionPhoto = async (url: string, label: string, subtitle: string) => {
    if (url.startsWith("data:image/")) {
      const data = url.split(",")[1];
      if (data) photos.push({ buffer: Buffer.from(data, "base64"), label, subtitle });
      return;
    }
    if (!url.startsWith(prefix)) return;
    let key: string;
    try {
      key = decodeURIComponent(url.slice(prefix.length));
    } catch {
      return;
    }
    if (seen.has(key)) return;
    seen.add(key);
    const file = await getInspectionPhotoFile(key);
    photos.push(file ? { buffer: file.buffer, label, subtitle } : { buffer: null, label, subtitle, failReason: MISSING });
  };

  for (const [idx, item] of (report.fieldPhotos || []).entries()) {
    if (!item) continue;
    const url = typeof item === "string" ? item : item.url;
    if (!url) continue;
    const slotLabel = typeof item === "object" && item.slotLabel ? item.slotLabel : `Foto Awal #${idx + 1}`;
    const source = typeof item === "object" && item.source === "gallery" ? "Unggahan galeri HP" : "Foto kamera langsung";
    await addInspectionPhoto(url, `Bukti awal pelapor: ${slotLabel}`, `Sumber: ${source}`);
  }

  for (const ev of report.verification?.evidenceDetails || []) {
    if (!ev?.photoUrl) continue;
    await addInspectionPhoto(
      ev.photoUrl,
      `Bukti inspeksi fisik: ${ev.caption || "Pemeriksaan lapangan"}`,
      `Petugas: ${report.verification?.confirmedBy || "BMS/BES"} · Waktu: ${report.verification?.confirmedAt || "-"}`
    );
  }

  for (const ms of milestones) {
    if (!ms.documentStorageKey) continue;
    const file = await getMilestoneDocumentFile(ms.documentStorageKey);
    const label = `Bukti milestone ${ms.targetProgress}% - ${ms.stageName}`;
    const subtitle = `Pengunggah: ${ms.actorName || "-"} (${ms.actorRole || "-"}) · Dokumen: ${ms.documentOriginalName || file?.fileName || "-"}`;
    if (!file) {
      photos.push({ buffer: null, label, subtitle, failReason: MISSING });
    } else if (file.mimeType.startsWith("image/") || /\.(jpe?g|png|webp)$/i.test(file.fileName)) {
      photos.push({ buffer: file.buffer, label, subtitle });
    }
  }

  return photos;
}

export async function buildFinalReportPdf(report: IncidentRecord, milestones?: MilestoneRecord[]): Promise<Buffer> {
  const list = milestones ?? (await getMilestones(report.id));
  return generateFinalReportPdf(report, list, await collectFinalReportPhotos(report, list), await loadExistingPhotosForPdf(report));
}

/**
 * Archives the final PDF in the report's Google Drive folder (category final_pdf). Called after case close;
 * the close itself never depends on this, and a Drive outage leaves the file PENDING for the worker.
 */
export async function archiveFinalReportPdf(report: IncidentRecord): Promise<StoreFileOutcome> {
  const buffer = await buildFinalReportPdf(report);
  const storageKey = `final_${report.id.replace(/[^a-zA-Z0-9_-]/g, "_")}.pdf`;
  const dir = path.join(getPrivateStoragePaths().root, "final-pdf");
  await fs.mkdir(dir, { recursive: true });
  const localPath = path.join(dir, storageKey);
  await fs.writeFile(localPath, buffer);
  return storeFile({
    category: "final_pdf",
    storageKey,
    reportId: report.id,
    buffer,
    mimeType: "application/pdf",
    originalName: finalPdfFileName(report.id),
    localPath,
  });
}
