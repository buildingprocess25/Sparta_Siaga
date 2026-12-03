import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { getBranchFocusTarget, getBranchMarkerVariant, getBranchStatus } from "../lib/map/branch-map-status";
import type { EarthquakeAssessmentSummary } from "../lib/earthquake-dashboard-status";

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), "utf8");

const finalized = (byBranch: Record<string, number>): EarthquakeAssessmentSummary => ({
  workflowStatus: "FINALIZED",
  deadlineAt: "2026-12-03T03:10:00.000Z",
  totalQualifyingStores: Object.values(byBranch).reduce((a, b) => a + b, 0),
  qualifyingStoresByBranch: byBranch,
});

test("no assessment means neutral: dot nationally, label from zoom 6", () => {
  const status = getBranchStatus("LAMPUNG", null);
  assert.equal(status, null);
  assert.equal(getBranchMarkerVariant(status, 5), "dot");
  assert.equal(getBranchMarkerVariant(status, 6), "pill");
  assert.equal(getBranchMarkerVariant(status, 7), "pill");
});

test("red branch keeps its label nationally", () => {
  const status = getBranchStatus("Lampung", { magnitude: 5.1, summary: finalized({ LAMPUNG: 2 }) });
  assert.equal(status?.tone, "red");
  assert.equal(getBranchMarkerVariant(status, 4), "pill");
});

test("green branch is a dot nationally", () => {
  const status = getBranchStatus("JEMBER", { magnitude: 5.1, summary: finalized({ LAMPUNG: 2 }) });
  assert.equal(status?.tone, "green");
  assert.equal(getBranchMarkerVariant(status, 4), "dot");
});

test("amber while the 10-minute window is open is labelled", () => {
  const status = getBranchStatus("JEMBER", {
    magnitude: 4.6,
    summary: { workflowStatus: "WAITING_WINDOW", deadlineAt: "2026-12-03T03:10:00.000Z", totalQualifyingStores: 0, qualifyingStoresByBranch: {} },
  });
  assert.equal(status?.tone, "amber");
  assert.equal(getBranchMarkerVariant(status, 4), "pill");
});

test("below M4,0 is a neutral green dot", () => {
  const status = getBranchStatus("LAMPUNG", { magnitude: 3.2, summary: finalized({}) });
  assert.equal(status?.tone, "green");
  assert.equal(getBranchMarkerVariant(status, 4), "dot");
});

test("single-store branch focus target falls back to the centre", () => {
  assert.equal(getBranchFocusTarget([{ latitude: -5.2, longitude: 104.4 }], 5).kind, "center");
  assert.equal(
    getBranchFocusTarget([{ latitude: -5.9, longitude: 104.1 }, { latitude: -4.8, longitude: 105.6 }], 5).kind,
    "bounds"
  );
});

test("dashboard and monitoring share the assessment hook", () => {
  const dashboard = read("app/(siaga)/page.tsx");
  const monitoring = read("app/(siaga)/monitoring/page.tsx");
  assert.match(dashboard, /useEarthquakeAssessment\(/);
  assert.match(monitoring, /useEarthquakeAssessment\(/);
  assert.doesNotMatch(dashboard, /\/assessment`/);
  assert.match(monitoring, /branchAssessment=\{branchAssessment\}/);
});
