import type { ReportApprovalEvent } from "./approval-event-service";
import { getReportSourceInfo } from "./display-formatters";

const RED = "#c0392b";
const FONT = "Arial,Helvetica,sans-serif";

const DISASTER_LABELS: Record<string, string> = {
  earthquake: "Gempa bumi",
  flood: "Banjir",
  fire: "Kebakaran",
  theft: "Pencurian",
  heavy_rain: "Hujan lebat / cuaca ekstrem",
  strong_wind: "Angin kencang / puting beliung",
  severe_building_damage: "Kerusakan bangunan",
  other: "Kejadian darurat lainnya",
};

export const disasterLabel = (type: string) => DISASTER_LABELS[type] || type;

/** Store names, notes and reporter names come from users; they must not break or inject HTML. */
export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const formatNumber = (n: number, digits = 1) =>
  n.toLocaleString("id-ID", { minimumFractionDigits: digits, maximumFractionDigits: digits });

function sourceKind(event: ReportApprovalEvent): "automatic" | "manual" | "unknown" {
  return getReportSourceInfo(event.reportOrigin).type;
}

/** "M 5,1 · kedalaman 10 km · 12,4 km dari toko" from whatever the report recorded. */
function earthquakeSummary(event: ReportApprovalEvent): string | null {
  const s = event.source;
  if (!s || s.magnitude == null) return null;
  const parts = [`M ${formatNumber(s.magnitude)}`];
  if (s.depth) parts.push(`kedalaman ${s.depth}`);
  if (s.distanceKm != null) parts.push(`${formatNumber(s.distanceKm)} km dari toko`);
  return parts.join(" · ");
}

function originLine(event: ReportApprovalEvent): string {
  const kind = sourceKind(event);
  if (kind === "automatic") {
    const agency = event.source?.earthquakeSource || "BMKG";
    return `Laporan otomatis: dibuat SPARTA Siaga dari data gempa ${agency}, lalu diperiksa petugas cabang.`;
  }
  if (kind === "manual") {
    const who = event.source?.reporterName;
    return who ? `Laporan manual: dilaporkan oleh ${who}, lalu diperiksa petugas cabang.` : "Laporan manual: dilaporkan petugas cabang.";
  }
  return "Laporan sudah diperiksa petugas cabang.";
}

const originLabel = (kind: ReturnType<typeof sourceKind>) =>
  kind === "automatic" ? "Otomatis (gempa)" : kind === "manual" ? "Manual" : "Belum diketahui";

export function buildHoApprovalEmailSubject(event: ReportApprovalEvent): string {
  const kind = sourceKind(event);
  const origin = kind === "automatic" ? "Otomatis gempa" : kind === "manual" ? "Manual" : "Laporan";
  const status = event.decision === "approved" ? "TERDAMPAK" : "AMAN";
  return `[SPARTA SIAGA] ${origin} · ${status} · ${event.storeName} (${event.branch}) · ${event.reportId}`;
}

export interface HoApprovalEmailSection {
  title: string;
  rows: Array<[string, string]>;
}

/** Sections under the headline, in order. Values are plain text; the HTML builder escapes them. */
export function hoApprovalEmailSections(event: ReportApprovalEvent): HoApprovalEmailSection[] {
  const kind = sourceKind(event);
  const sections: HoApprovalEmailSection[] = [
    {
      title: "Laporan",
      rows: [
        ["Nomor laporan", event.reportId],
        ["Asal laporan", originLabel(kind)],
        ["Toko", event.storeId ? `${event.storeName} (${event.storeId})` : event.storeName],
        ["Cabang", event.locationCity ? `${event.branch} (${event.locationCity})` : event.branch],
      ],
    },
  ];

  if (kind === "automatic") {
    const rows: Array<[string, string]> = [];
    const quake = earthquakeSummary(event);
    if (quake) rows.push(["Gempa", quake]);
    if (event.source?.place) rows.push(["Lokasi gempa", event.source.place]);
    if (event.source?.time) rows.push(["Waktu gempa", event.source.time]);
    if (rows.length) sections.push({ title: `Data gempa ${event.source?.earthquakeSource || "BMKG"}`, rows });
  } else {
    const rows: Array<[string, string]> = [["Jenis kejadian", disasterLabel(event.disasterType)]];
    if (event.source?.reporterName) {
      const role = event.source.reporterRole ? ` (${event.source.reporterRole.toUpperCase()})` : "";
      rows.push(["Dilaporkan oleh", `${event.source.reporterName}${role}`]);
    }
    sections.push({ title: "Kejadian", rows });
  }

  sections.push({
    title: "Persetujuan",
    rows: [
      ["Disetujui oleh", `${event.decidedBy.name} (${(event.decidedBy.role || "bm").toUpperCase()})`],
      ["Waktu persetujuan", event.decidedAt],
      ["Foto pemeriksaan", `${event.evidenceCount} foto`],
    ],
  });
  return sections;
}

export interface HoApprovalEmailLogos {
  alfamart: string;
  sparta: string;
}

function chip(text: string, bg: string, fg: string): string {
  return `<span style="display:inline-block;background-color:${bg};color:${fg};font-size:12px;font-weight:700;line-height:16px;padding:4px 10px;border-radius:12px;">${escapeHtml(text)}</span>`;
}

function sectionHtml(section: HoApprovalEmailSection): string {
  const rows = section.rows
    .map(
      ([label, value]) => `<tr>
                  <td valign="top" style="padding:8px 0;border-top:1px solid #eef0f2;color:#6b7280;font-size:13px;line-height:19px;width:40%;">${escapeHtml(label)}</td>
                  <td valign="top" style="padding:8px 0;border-top:1px solid #eef0f2;color:#111827;font-size:13px;line-height:19px;">${escapeHtml(value)}</td>
                </tr>`
    )
    .join("\n                ");
  return `<tr>
            <td style="padding:0 32px 20px;">
              <div style="color:#111827;font-size:14px;font-weight:700;line-height:20px;padding-bottom:6px;">${escapeHtml(section.title)}</div>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
                ${rows}
              </table>
            </td>
          </tr>`;
}

/**
 * @param logos image sources for the header; default to the public URLs under appUrl.
 *   The mailer passes cid: references so the logos show even where remote images are blocked.
 */
export function generateHoApprovalEmailHtml(
  event: ReportApprovalEvent,
  recipientName: string | undefined,
  appUrl: string,
  logos?: HoApprovalEmailLogos
): string {
  const base = appUrl.replace(/\/$/, "");
  const reportUrl = `${base}/reports?search=${encodeURIComponent(event.reportId)}`;
  const logoSrc = logos ?? { alfamart: `${base}/brand/alfamart_logo.png`, sparta: `${base}/brand/building_logo.png` };
  const affected = event.decision === "approved";
  const kind = sourceKind(event);

  const status = affected
    ? { chip: chip("Toko terdampak", "#FCEBEB", "#A32D2D"), note: "Perlu tindak lanjut perbaikan." }
    : { chip: chip("Toko aman", "#EAF3DE", "#3B6D11"), note: "Operasional normal, tidak perlu perbaikan." };
  const originChip =
    kind === "automatic"
      ? chip("Laporan otomatis · gempa", "#E6F1FB", "#185FA5")
      : kind === "manual"
        ? chip("Laporan manual", "#F1EFE8", "#5F5E5A")
        : "";

  const storeTitle = event.storeId ? `${event.storeName} (${event.storeId})` : event.storeName;
  const preheader = `${affected ? "Toko terdampak" : "Toko aman"} · ${event.storeName} · ${event.reportId}`;
  const notes = event.decisionNotes
    ? `<tr>
            <td style="padding:0 32px 20px;">
              <div style="color:#111827;font-size:14px;font-weight:700;line-height:20px;padding-bottom:6px;">Catatan BM</div>
              <div style="border-left:3px solid #d1d5db;padding:2px 0 2px 12px;color:#374151;font-size:13px;line-height:20px;">${escapeHtml(event.decisionNotes)}</div>
            </td>
          </tr>`
    : "";

  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(buildHoApprovalEmailSubject(event))}</title>
</head>
<body style="margin:0;padding:0;background-color:#f3f4f6;font-family:${FONT};">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#f3f4f6;">${escapeHtml(preheader)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f3f4f6;">
    <tr>
      <td align="center" style="padding:24px 12px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background-color:#ffffff;border:1px solid #e5e7eb;border-radius:8px;overflow:hidden;font-family:${FONT};">
          <tr>
            <td style="background-color:${RED};padding:16px 32px;">
              <table role="presentation" cellpadding="0" cellspacing="0">
                <tr>
                  <td valign="middle" style="padding-right:12px;">
                    <img src="${logoSrc.alfamart}" alt="Alfamart" width="86" height="32" style="display:block;width:86px;height:32px;border:0;" />
                  </td>
                  <td valign="middle" style="padding-right:12px;">
                    <div style="width:1px;height:28px;background-color:#e08b82;"></div>
                  </td>
                  <td valign="middle" style="padding-right:8px;">
                    <img src="${logoSrc.sparta}" alt="" width="22" height="28" style="display:block;width:22px;height:28px;border:0;" />
                  </td>
                  <td valign="middle" style="color:#ffffff;font-size:16px;font-weight:700;line-height:20px;">SPARTA Siaga</td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 32px 4px;">
              <div style="padding-bottom:14px;">${originChip}${originChip ? "&nbsp;" : ""}${status.chip}</div>
              <div style="color:#6b7280;font-size:13px;line-height:18px;">Laporan bencana disetujui BM</div>
              <h1 style="margin:2px 0 4px;color:#111827;font-size:20px;line-height:28px;font-weight:700;">${escapeHtml(storeTitle)}</h1>
              <div style="color:#6b7280;font-size:13px;line-height:18px;">Cabang ${escapeHtml(event.branch)} · <span style="color:${RED};font-weight:700;">${escapeHtml(event.reportId)}</span></div>
            </td>
          </tr>
          <tr>
            <td style="padding:20px 32px 20px;">
              ${recipientName ? `<p style="margin:0 0 8px;color:#111827;font-size:14px;line-height:21px;">Yth. Bapak/Ibu ${escapeHtml(recipientName)},</p>` : ""}
              <p style="margin:0;color:#374151;font-size:14px;line-height:21px;">${escapeHtml(originLine(event))} Branch Manager sudah menyetujui hasilnya. ${escapeHtml(status.note)}</p>
            </td>
          </tr>
          ${hoApprovalEmailSections(event).map(sectionHtml).join("\n          ")}
          ${notes}
          <tr>
            <td style="padding:4px 32px 28px;">
              <table role="presentation" cellpadding="0" cellspacing="0">
                <tr>
                  <td style="background-color:${RED};border-radius:6px;">
                    <a href="${reportUrl}" style="display:inline-block;color:#ffffff;font-size:14px;font-weight:700;line-height:20px;text-decoration:none;padding:12px 28px;">Buka laporan</a>
                  </td>
                </tr>
              </table>
              <p style="margin:12px 0 0;color:#6b7280;font-size:12px;line-height:18px;">Tombol tidak berfungsi? Salin alamat ini ke browser:<br /><a href="${reportUrl}" style="color:#6b7280;word-break:break-all;">${escapeHtml(reportUrl)}</a></p>
            </td>
          </tr>
          <tr>
            <td style="background-color:#f9fafb;border-top:1px solid #e5e7eb;padding:16px 32px;">
              <p style="margin:0;color:#9ca3af;font-size:11px;line-height:17px;">Anda menerima email ini karena terdaftar sebagai pengguna Head Office di SPARTA Siaga. Email dikirim otomatis, mohon tidak dibalas.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function generateHoApprovalEmailText(event: ReportApprovalEvent): string {
  const status = event.decision === "approved" ? "TERDAMPAK: perlu tindak lanjut perbaikan" : "AMAN: operasional normal";
  const sections = hoApprovalEmailSections(event)
    .map((s) => [s.title, ...s.rows.map(([label, value]) => `  ${label}: ${value}`)].join("\n"))
    .join("\n\n");
  const notes = event.decisionNotes ? `\n\nCatatan BM\n  ${event.decisionNotes}` : "";
  return `SPARTA SIAGA: laporan bencana disetujui BM

${originLine(event)}
Status: ${status}

${sections}${notes}

Email ini dikirim otomatis oleh SPARTA Siaga. Mohon tidak dibalas.`;
}
