/**
 * SPARTA SIAGA report PDFs (Laporan Awal, Ringkasan Monitoring, Laporan Final).
 * Content per report type lives here; page layout lives in lib/pdf/report-layout.ts.
 */

import { formatReportDate, getHoAttentionReasons, getReportTarget, reportStatusLabel } from "@/lib/ho-report-monitoring";
import { renderReportPdf, type Pair, type ReportPdfModel, type ReportPdfPhoto, type ReportPdfSection, type ReportPdfSignature } from "@/lib/pdf/report-layout";

type ExistingPhotos = ReportPdfModel["existingPhotos"];
import { IncidentRecord, MilestoneRecord, MILESTONE_ORDER, MILESTONE_CONFIG, type TimelineEvent } from "@/types/incident";

export type { ReportPdfPhoto } from "@/lib/pdf/report-layout";

/** ISO timestamps become WIB date-times; values already formatted (e.g. "03/12/2026 10:00 WIB") stay as they are. */
function wib(value: string | null | undefined): string {
  if (!value) return "-";
  if (!/^\d{4}-\d{2}-\d{2}T/.test(value) || Number.isNaN(Date.parse(value))) return value;
  return (
    new Date(value).toLocaleString("id-ID", {
      timeZone: "Asia/Jakarta",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }) + " WIB"
  );
}

function isSimulation(report: IncidentRecord): boolean {
  return Boolean(report.earthquakeSource?.toUpperCase().includes("SIMULASI"));
}

function originLabel(report: IncidentRecord): string {
  if (isSimulation(report)) return "Simulasi internal";
  return report.reportOrigin === "automatic_earthquake" ? "Otomatis (gempa)" : "Manual lapangan";
}

function eventLabel(report: IncidentRecord): string {
  const type = (report.disasterType || "-").toUpperCase();
  const eq = report.disasterMetadata;
  if (!eq?.magnitude) return type;
  const source = report.earthquakeSource ? `, ${report.earthquakeSource}` : "";
  return `${type} M${eq.magnitude}${eq.depth ? `, ${eq.depth} km` : ""}${source}`;
}

function conditionLabel(report: IncidentRecord): string {
  const ver = report.verification;
  if (ver?.condition === "damaged" || ver?.isDamaged === true) return "Ada kerusakan";
  if (ver?.condition === "safe" || ver?.isDamaged === false) return "Aman";
  if (ver?.condition === "uncertain") return "Belum pasti";
  return report.reportOrigin === "automatic_earthquake" ? "Menunggu inspeksi fisik" : "Belum diperiksa";
}

function bnmDecisionLabel(decision: string | undefined): string {
  switch (decision) {
    case "approved":
      return "Kerusakan disetujui";
    case "safe":
      return "Dinyatakan aman";
    case "rejected":
      return "Ditolak";
    case "clarification_requested":
      return "Perlu klarifikasi";
    default:
      return "Belum diputuskan";
  }
}

function locationName(report: IncidentRecord): string {
  const isToko = (report.tkpType || "toko").toLowerCase() === "toko";
  return `${report.locationNameSnapshot || report.storeName || "-"} (${isToko ? "Toko" : "DC"})`;
}

function metaFor(report: IncidentRecord, officer: string | null | undefined): { left: Pair[]; right: Pair[] } {
  return {
    left: [
      ["Lokasi", locationName(report)],
      ["Kode Toko / DC", report.storeId || "-"],
      ["Cabang", `${report.branch || "-"}${report.locationCity ? ` (${report.locationCity})` : ""}`],
      ["Jenis Kejadian", eventLabel(report)],
    ],
    right: [
      ["No. Laporan", report.id],
      ["Tanggal Kejadian", wib(report.date || report.createdAt)],
      ["Status", reportStatusLabel(report.status)],
      ["Petugas", officer || "-"],
    ],
  };
}

function disasterSection(report: IncidentRecord): ReportPdfSection {
  const eq = report.disasterMetadata;
  if (!eq) {
    return {
      kind: "fields",
      title: "Parameter Kejadian",
      rows: [
        ["Asal Laporan", originLabel(report)],
        ["Pelapor", `${report.reporter?.name || "-"} (${report.reporter?.role || "Petugas lapangan"})`],
      ],
    };
  }
  return {
    kind: "fields",
    title: "Parameter Bencana & Sumber Informasi",
    rows: [
      ["Asal Laporan", originLabel(report)],
      ["Magnitudo / Kedalaman", `${eq.magnitude ?? "-"} / ${eq.depth ? `${eq.depth} km` : "-"}`],
      ["Pusat Gempa", eq.place || "-"],
      ["Waktu Gempa", wib(eq.time)],
      ["Jarak ke Lokasi", eq.distanceKm != null ? `${eq.distanceKm} km` : "-"],
      ["Sumber Data / ID Event", `${report.earthquakeSource || "-"} / ${report.earthquakeEventId || "-"}`],
    ],
  };
}

function inspectionSection(report: IncidentRecord): ReportPdfSection[] {
  const ver = report.verification;
  const isAuto = report.reportOrigin === "automatic_earthquake";
  const photoCount = ver?.evidenceDetails?.length || ver?.photos?.length || 0;
  const sections: ReportPdfSection[] = [
    {
      kind: "fields",
      title: "Hasil Pemeriksaan Kondisi Lapangan (BMS / BES / BBS)",
      rows: [
        ["Petugas Pemeriksa", ver?.confirmedBy || (isAuto ? "Menunggu petugas cabang" : "Belum diverifikasi")],
        ["Waktu Pemeriksaan", wib(ver?.confirmedAt)],
        ["Kondisi Fisik", conditionLabel(report)],
        ["Tingkat Kerusakan", ver?.severity || "-"],
        ["Status Operasional", ver?.operationalStatus || "-"],
        ["Jumlah Bukti Foto", `${photoCount} berkas`],
        ["Catatan Pemeriksaan", ver?.notes || "Tidak ada catatan tambahan."],
      ],
    },
  ];
  if (!ver?.confirmedBy && isAuto) {
    sections.push({
      kind: "text",
      title: "Peringatan",
      tone: "warning",
      lines: ["Laporan otomatis sistem. Bukti fisik inspeksi belum tersedia (menunggu kunjungan petugas)."],
    });
  }
  return sections;
}

function bnmSection(report: IncidentRecord): ReportPdfSection {
  const approval = report.verification?.bmApproval;
  return {
    kind: "fields",
    title: "Persetujuan Awal BnM Manajer",
    rows: [
      ["Keputusan", bnmDecisionLabel(approval?.decision)],
      ["Diputuskan oleh", approval?.decidedBy || "-"],
      ["Waktu Keputusan", wib(approval?.decidedAt)],
      ["Catatan BnM", approval?.decisionNotes || approval?.clarificationReason || approval?.rejectionReason || "-"],
    ],
  };
}

function lastTimeline(report: IncidentRecord, stages: string[]): TimelineEvent | undefined {
  return (report.timeline || [])
    .slice()
    .reverse()
    .find((t) => stages.includes(t.stage || ""));
}

/** "Budi (BMS)" -> { name: "Budi", role: "BMS" } */
function splitActor(actor: string | undefined): { name: string | null; role: string | null } {
  if (!actor) return { name: null, role: null };
  const match = actor.match(/^(.*?)\s*\(([^)]*)\)\s*$/);
  return match ? { name: match[1].trim() || null, role: match[2].trim() || null } : { name: actor.trim(), role: null };
}

export function finalReportSignatures(report: IncidentRecord): ReportPdfSignature[] {
  const submitted = lastTimeline(report, ["Pengajuan Penyelesaian"]);
  const checked = lastTimeline(report, ["Persetujuan Koordinator"]);
  const approved = lastTimeline(report, ["Laporan Ditutup", "Persetujuan Final"]);
  const maker = splitActor(submitted?.actor);
  const checker = splitActor(checked?.actor);
  const approver = splitActor(approved?.actor);
  return [
    {
      heading: "Dibuat oleh :",
      roleLabel: maker.role ? `PIC Pelaksana (${maker.role})` : "PIC Pelaksana (BMS / BES / BBS)",
      name: maker.name,
      date: submitted?.timestamp ?? null,
      decision: "Diajukan",
    },
    {
      heading: "Diperiksa oleh :",
      roleLabel: checker.role ? `Koordinator (${checker.role})` : "Koordinator (BMC / BEC / BBC)",
      name: checker.name,
      date: checked?.timestamp ?? null,
      decision: "Disetujui",
    },
    {
      heading: "Disetujui oleh :",
      roleLabel: "BnM Manajer",
      name: approver.name,
      date: approved?.timestamp ?? null,
      decision: "Disetujui & ditutup",
    },
  ];
}

/** Laporan Awal: kondisi lapangan dan persetujuan awal. Bukan bukti penyelesaian pekerjaan. */
export async function generateInitialReportPdf(
  report: IncidentRecord,
  photos: ReportPdfPhoto[] = [],
  existingPhotos: ExistingPhotos = null
): Promise<Buffer> {
  return renderReportPdf({
    title: "Laporan Awal Pemeriksaan Kondisi Lapangan",
    statusLine: `Laporan Awal · Status: ${reportStatusLabel(report.status)}`,
    statusTone: "progress",
    meta: metaFor(report, report.verification?.confirmedBy),
    sections: [disasterSection(report), ...inspectionSection(report), bnmSection(report)],
    existingPhotos,
    photosTitle: "Bukti Foto Laporan & Pemeriksaan Lapangan",
    photos,
    footerNote: "SPARTA SIAGA · Bukan bukti penyelesaian pekerjaan (penutupan kasus memakai Laporan Final).",
  });
}

/** Ringkasan monitoring untuk HO dan cabang. Bukan persetujuan, penutupan, atau bukti selesai. */
export async function generateMonitoringReportPdf(
  report: IncidentRecord,
  photos: ReportPdfPhoto[] = [],
  existingPhotos: ExistingPhotos = null
): Promise<Buffer> {
  const target = getReportTarget(report);
  const issues = getHoAttentionReasons(report);
  const latest = (report.timeline || []).slice(-6);
  return renderReportPdf({
    title: "Ringkasan Monitoring Laporan",
    statusLine: `Monitoring · Status: ${reportStatusLabel(report.status)} · Bukan dokumen final`,
    statusTone: "neutral",
    meta: metaFor(report, report.primaryPicName || report.maintenanceTicket?.assignedTechnician),
    sections: [
      {
        kind: "fields",
        title: "Status Pekerjaan",
        rows: [
          ["Target Selesai", target ? formatReportDate(target) : "Belum ditentukan"],
          ["Progres Fisik", report.progress > 0 ? `${report.progress}%` : "Belum ada progres tercatat"],
          ["ID Pekerjaan", report.maintenanceTicket?.ticketId || report.externalWorkId || "Belum tersedia"],
          ["Deskripsi Pekerjaan", report.maintenanceTicket?.workDescription || "-"],
          ["Update Terakhir", wib(report.updatedAt)],
        ],
      },
      ...inspectionSection(report),
      bnmSection(report),
      {
        kind: "table",
        title: "Riwayat Aktivitas Terbaru",
        headers: ["Waktu", "Aktivitas", "Pelaksana"],
        widths: [1.1, 2.2, 1.4],
        rows: latest.map((e) => [wib(e.timestamp), e.label || e.stage || "-", e.actor || "-"]),
        emptyText: "Belum ada aktivitas tambahan.",
      },
      {
        kind: "text",
        title: "Perlu Perhatian (Berdasarkan Data Terkini)",
        tone: issues.length ? "warning" : "normal",
        lines: issues.length ? issues.map((i) => `- ${i}`) : ["Tidak ada kondisi khusus yang teridentifikasi oleh aturan monitoring."],
      },
    ],
    existingPhotos,
    photosTitle: "Bukti Foto Pemeriksaan",
    photos,
    footerNote: "SPARTA SIAGA · Ringkasan pemantauan internal, bukan persetujuan maupun bukti penyelesaian.",
  });
}

function defaultMilestones(report: IncidentRecord): MilestoneRecord[] {
  const now = new Date().toISOString();
  return MILESTONE_ORDER.map((k) => ({
    id: `ms_${k}`,
    reportId: report.id,
    stageOrder: MILESTONE_CONFIG[k].order,
    stageKey: k,
    stageName: MILESTONE_CONFIG[k].label,
    targetProgress: MILESTONE_CONFIG[k].progress,
    status: "SUBMITTED" as const,
    revisions: [],
    createdAt: now,
    updatedAt: now,
  }));
}

/** Laporan Final (berita acara penyelesaian) untuk laporan berstatus CLOSED. */
export async function generateFinalReportPdf(
  report: IncidentRecord,
  milestones: MilestoneRecord[] = [],
  photos: ReportPdfPhoto[] = [],
  existingPhotos: ExistingPhotos = null
): Promise<Buffer> {
  const list = milestones.length > 0 ? milestones : defaultMilestones(report);
  const closing = lastTimeline(report, ["Laporan Ditutup", "Persetujuan Final"]);
  const ticket = report.maintenanceTicket;
  return renderReportPdf({
    title: "Berita Acara Penyelesaian Pekerjaan",
    statusLine: "Laporan Final · Status: CLOSED",
    statusTone: "final",
    meta: metaFor(report, report.primaryPicName || report.verification?.confirmedBy),
    sections: [
      disasterSection(report),
      {
        kind: "fields",
        title: "Ringkasan Estimasi & Pekerjaan",
        rows: [
          ["Kondisi Awal", `${conditionLabel(report)}${report.verification?.severity ? ` (${report.verification.severity})` : ""}`],
          ["ID Pekerjaan", ticket?.ticketId || report.externalWorkId || "-"],
          ["Deskripsi Pekerjaan", ticket?.workDescription || "-"],
          ["Estimasi Biaya", ticket?.costEstimate || "-"],
          ["Progres Pekerjaan", `${report.progress ?? 100}%`],
        ],
      },
      {
        kind: "table",
        title: "Tahapan Milestone Penanganan",
        headers: ["Tahap", "Target", "Dokumen Bukti", "Pengunggah", "Waktu Submit"],
        widths: [1.4, 0.6, 1.8, 1.5, 1.2],
        rows: list.map((ms) => [
          ms.stageName,
          `${ms.targetProgress}%`,
          ms.documentOriginalName || (ms.documentStorageKey ? "Berkas terverifikasi" : "Belum ada"),
          ms.actorName ? `${ms.actorName}${ms.actorRole ? ` (${ms.actorRole.toUpperCase()})` : ""}` : "-",
          wib(ms.submittedAt),
        ]),
      },
      {
        kind: "fields",
        title: "Keputusan Persetujuan Final BnM Manajer",
        rows: [
          ["Keputusan", "Disetujui & ditutup (CLOSED)"],
          ["Waktu Penutupan", wib(closing?.timestamp || report.closedAt || report.updatedAt)],
          ["Catatan Penutupan", closing?.notes || "Pekerjaan fisik diverifikasi selesai dan disetujui untuk ditutup."],
        ],
      },
    ],
    existingPhotos,
    photosTitle: "Bukti Foto Pemeriksaan & Milestone",
    photos,
    signatures: finalReportSignatures(report),
    footerNote: "SPARTA SIAGA · Laporan Final. Seluruh bukti tersimpan di arsip Google Drive laporan ini.",
  });
}
