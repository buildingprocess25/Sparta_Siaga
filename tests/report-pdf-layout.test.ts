import test from "node:test";
import assert from "node:assert/strict";
import zlib from "node:zlib";
import sharp from "sharp";
import { PDFDocument } from "pdf-lib";
import { renderReportPdf, wrapPdfText, toPdfSafeText } from "../lib/pdf/report-layout";
import { finalReportSignatures, generateFinalReportPdf, generateInitialReportPdf, generateMonitoringReportPdf } from "../lib/pdf-generator";
import { matchReportId } from "../scripts/migrate-storage-to-drive";
import type { IncidentRecord } from "../types/incident";

/** Text drawn by pdf-lib: inflate every content stream and decode its hex string operands. */
function pdfText(pdf: Buffer): string {
  const raw = pdf.toString("latin1");
  const out: string[] = [];
  const re = /stream\r?\n/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw))) {
    const start = m.index + m[0].length;
    const end = raw.indexOf("endstream", start);
    if (end < 0) break;
    try {
      const body = zlib.inflateSync(pdf.subarray(start, end)).toString("latin1");
      for (const hex of body.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)) out.push(Buffer.from(hex[1], "hex").toString("latin1"));
    } catch {
      // not a deflated content stream (images, fonts)
    }
    re.lastIndex = end + "endstream".length;
  }
  return out.join("\n");
}

const baseReport = {
  id: "LAP-EQ-TEST-001",
  storeId: "T001",
  storeName: "Toko Uji",
  branch: "Bandung",
  disasterType: "gempa",
  status: "closed",
  progress: 100,
  createdAt: "2026-12-01T03:00:00.000Z",
  updatedAt: "2026-12-02T03:00:00.000Z",
  earthquakeSource: "BMKG",
  disasterMetadata: { magnitude: 5.4, depth: "10", place: "Jawa Barat", time: "2026-12-01T02:55:00.000Z", distanceKm: 12 },
  timeline: [
    { stage: "Pengajuan Penyelesaian", timestamp: "01/12/2026 10:00 WIB", actor: "Budi (BMS)" },
    { stage: "Persetujuan Koordinator", timestamp: "01/12/2026 11:00 WIB", actor: "Citra (BMC)" },
    { stage: "Laporan Ditutup", timestamp: "02/12/2026 09:00 WIB", actor: "Dewi (BnM Manajer Bandung)", notes: "Selesai" },
  ],
} as unknown as IncidentRecord;

async function pageCount(pdf: Buffer): Promise<number> {
  return (await PDFDocument.load(pdf)).getPageCount();
}

test("final PDF has the company header, metadata and three signature levels", async () => {
  const pdf = await generateFinalReportPdf(baseReport, []);
  assert.equal(pdf.subarray(0, 5).toString("latin1"), "%PDF-");
  assert.equal(await pageCount(pdf), 1);
  const text = pdfText(pdf);
  for (const expected of [
    "PT Sumber Alfaria Trijaya Tbk",
    "Division : Property & Development",
    "Department : Building & Maintenance",
    "BERITA ACARA PENYELESAIAN PEKERJAAN",
    "LAP-EQ-TEST-001",
    "Dibuat oleh :",
    "Diperiksa oleh :",
    "Disetujui oleh :",
    "Budi",
    "Citra",
    "Dewi",
    "Halaman 1 dari 1",
  ]) {
    assert.ok(text.includes(expected), `missing "${expected}"`);
  }
  assert.match(text, /Dicetak .* WIB/);
});

test("signature roles come from the timeline, with role defaults when not recorded", () => {
  const [made, checked, approved] = finalReportSignatures(baseReport);
  assert.deepEqual([made.name, made.roleLabel], ["Budi", "PIC Pelaksana (BMS)"]);
  assert.deepEqual([checked.name, checked.roleLabel], ["Citra", "Koordinator (BMC)"]);
  assert.deepEqual([approved.name, approved.roleLabel], ["Dewi", "BnM Manajer"]);

  const empty = finalReportSignatures({ ...baseReport, timeline: [] } as IncidentRecord);
  assert.equal(empty[0].name, null);
  assert.equal(empty[0].roleLabel, "PIC Pelaksana (BMS / BES / BBS)");
  assert.equal(empty[1].roleLabel, "Koordinator (BMC / BEC / BBC)");
});

test("missing and corrupt photos become placeholders instead of failing the PDF", async () => {
  const good = await sharp({ create: { width: 80, height: 60, channels: 3, background: { r: 20, g: 60, b: 90 } } }).png().toBuffer();
  const pdf = await generateInitialReportPdf({ ...baseReport, status: "pending" } as unknown as IncidentRecord, [
    { buffer: good, label: "Foto bagus" },
    { buffer: null, label: "Foto hilang", failReason: "Foto tidak ditemukan di penyimpanan" },
    { buffer: Buffer.from("bukan gambar"), label: "Foto rusak" },
  ]);
  const text = pdfText(pdf);
  assert.ok(text.includes("[ Foto tidak ditemukan di penyimpanan ]"));
  assert.ok(text.includes("[ Format foto tidak dapat diproses ]"));
  assert.ok(text.includes("Foto bagus"));
  assert.ok((await PDFDocument.load(pdf)).getPageCount() >= 1);
});

test("automatic report without inspection shows the warning; monitoring is marked non-final", async () => {
  const auto = { ...baseReport, status: "pending", reportOrigin: "automatic_earthquake", verification: undefined } as unknown as IncidentRecord;
  assert.ok(pdfText(await generateInitialReportPdf(auto)).includes("Bukti fisik inspeksi belum tersedia"));
  assert.ok(pdfText(await generateMonitoringReportPdf(auto)).includes("Bukan dokumen final"));
});

test("long tables continue on new pages with numbered footers", async () => {
  const rows = Array.from({ length: 120 }, (_, i) => [`Baris ${i + 1}`, "Isi"]);
  const pdf = await renderReportPdf({
    title: "Uji",
    statusLine: "Uji",
    statusTone: "neutral",
    meta: { left: [], right: [] },
    sections: [{ kind: "table", title: "Tabel", headers: ["A", "B"], widths: [1, 1], rows }],
  });
  const pages = await pageCount(pdf);
  assert.ok(pages >= 2);
  const text = pdfText(pdf);
  assert.ok(text.includes(`Halaman ${pages} dari ${pages}`));
  assert.ok(text.includes("Baris 120"));
});

test("text helpers keep WinAnsi-safe output and wrap long words", () => {
  assert.equal(toPdfSafeText("Gempa 5,4 \u{1F30B} ok"), "Gempa 5,4 ? ok");
  const font = { widthOfTextAtSize: (t: string, size: number) => t.length * size * 0.5 };
  const lines = wrapPdfText("a ".repeat(5) + "x".repeat(40), font, 10, 50);
  assert.ok(lines.every((l) => font.widthOfTextAtSize(l, 10) <= 50));
});

test("migration script matches storage keys to the longest report id", () => {
  const ids = ["LAP-10", "LAP-1"];
  assert.equal(matchReportId("wm_LAP-10_1_a.jpg", "inspection", ids), "LAP-10");
  assert.equal(matchReportId("wm_LAP-1_1_a.jpg", "inspection", ids), "LAP-1");
  assert.equal(matchReportId("doc_LAP-1_x.pdf", "milestone", ids), "LAP-1");
  assert.equal(matchReportId("LAP-10_bukti.png", "readiness", ids), "LAP-10");
  assert.equal(matchReportId("random.jpg", "inspection", ids), null);
});
