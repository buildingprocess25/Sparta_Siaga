import assert from "node:assert/strict";
import test from "node:test";
import type { ReportApprovalEvent } from "../lib/approval-event-service";
import {
  buildHoApprovalEmailSubject,
  generateHoApprovalEmailHtml,
  generateHoApprovalEmailText,
} from "../lib/ho-approval-email-template";

const base: ReportApprovalEvent = {
  eventId: "appr_LAP-1",
  reportId: "LAP-EQ-2026-0142",
  decision: "approved",
  outcomeStatus: "confirmed_affected",
  disasterType: "earthquake",
  reportOrigin: "automatic_earthquake",
  branch: "BANDUNG",
  storeId: "T123",
  storeName: "CEMARA <b>&</b>",
  decidedBy: { userId: "u1", name: "Andi", role: "bm" },
  decidedAt: "4 Des 2026, 09.42 WIB",
  condition: "damaged",
  evidenceCount: 6,
  publishedToHo: true,
  createdAt: "2026-12-04T02:42:00Z",
  source: { earthquakeSource: "BMKG", magnitude: 5.1, depth: "10 km", distanceKm: 12.4, place: "Barat Daya Kab. Bandung" },
};

test("laporan otomatis gempa: subjek, badge, dan data gempa", () => {
  const html = generateHoApprovalEmailHtml(base, "Budi", "https://siaga.example.id/");
  assert.match(buildHoApprovalEmailSubject(base), /^\[SPARTA SIAGA\] Otomatis gempa · TERDAMPAK · /);
  assert.match(html, /Laporan otomatis · gempa/);
  assert.match(html, /M 5,1 · kedalaman 10 km · 12,4 km dari toko/);
  assert.match(html, /data gempa BMKG/);
  assert.match(html, /https:\/\/siaga\.example\.id\/reports\?search=LAP-EQ-2026-0142/);
  assert.ok(html.includes("https://siaga.example.id/brand/alfamart_logo.png"));
  assert.ok(!html.includes("<b>&</b>"), "nama toko harus di-escape");
  assert.match(html, /CEMARA &lt;b&gt;&amp;&lt;\/b&gt;/);
  assert.ok(!html.includes("Dilaporkan oleh"));
});

test("laporan manual: pelapor dan jenis kejadian, tanpa data gempa", () => {
  const manual: ReportApprovalEvent = {
    ...base,
    reportOrigin: "manual",
    disasterType: "flood",
    decision: "safe",
    outcomeStatus: "confirmed_safe",
    source: { reporterName: "Siti", reporterRole: "bms" },
  };
  const html = generateHoApprovalEmailHtml(manual, undefined, "https://siaga.example.id");
  assert.match(buildHoApprovalEmailSubject(manual), /^\[SPARTA SIAGA\] Manual · AMAN · /);
  assert.match(html, /Laporan manual/);
  assert.match(html, /Dilaporkan oleh/);
  assert.match(html, /Siti \(BMS\)/);
  assert.match(html, /Banjir/);
  assert.match(html, /Toko aman/);
  assert.ok(!html.includes("Lokasi gempa"));
  assert.match(generateHoApprovalEmailText(manual), /Laporan manual: dilaporkan oleh Siti/);
});

test("logo memakai cid bila dilampirkan, catatan BM tampil", () => {
  const html = generateHoApprovalEmailHtml(
    { ...base, decisionNotes: "Atap gudang retak" },
    "Budi",
    "https://siaga.example.id",
    { alfamart: "cid:siaga-logo-alfamart", sparta: "cid:siaga-logo-sparta" }
  );
  assert.ok(html.includes('src="cid:siaga-logo-alfamart"'));
  assert.ok(!html.includes("/brand/alfamart_logo.png"));
  assert.match(html, /Catatan BM/);
  assert.match(html, /Atap gudang retak/);
});
