import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  summarizeEarthquakeAssessment,
  deriveQuakeCardStatus,
  formatWibDateTime,
} from "../lib/earthquake-dashboard-status";
import { LatestQuakeCard } from "../components/dashboard/latest-quake-card";

const decided = (stores: Array<{ cabang: string; branch_code?: string | null }>) => ({
  v1_mmi_workflow: {
    status: "FINALIZED",
    window_started_at: "2026-12-02T03:00:00.000Z",
    deadline_at: "2026-12-02T03:10:00.000Z",
    decision: { qualifyingStores: stores.map((s, i) => ({ kode_toko: `T${i}`, nama_toko: "x", ...s })) },
  },
});

test("summary counts qualifying stores per branch and never exposes store details", () => {
  const summary = summarizeEarthquakeAssessment(decided([{ cabang: "LAMPUNG" }, { cabang: "LAMPUNG" }, { cabang: "Sidoarjo" }]));
  assert.deepEqual(summary, {
    workflowStatus: "FINALIZED",
    deadlineAt: "2026-12-02T03:10:00.000Z",
    totalQualifyingStores: 3,
    qualifyingStoresByBranch: { LAMPUNG: 2, SIDOARJO: 1 },
  });
});

test("summary of an event with no workflow yet is NOT_RECORDED", () => {
  assert.equal(summarizeEarthquakeAssessment(undefined).workflowStatus, "NOT_RECORDED");
  assert.equal(summarizeEarthquakeAssessment({}).workflowStatus, "NOT_RECORDED");
});

test("below M4,0 is green, monitoring only, whatever the workflow says", () => {
  const status = deriveQuakeCardStatus({ magnitude: 3.2, assessment: summarizeEarthquakeAssessment(undefined) });
  assert.equal(status.tone, "green");
  assert.equal(status.count, 0);
  assert.match(status.label, /Cukup dipantau/);
});

test("M4,0 and above still inside the 10-minute window is amber with the decision deadline", () => {
  const status = deriveQuakeCardStatus({
    magnitude: 4.5,
    assessment: { workflowStatus: "WAITING_WINDOW", deadlineAt: "2026-12-02T03:10:00.000Z", totalQualifyingStores: 0, qualifyingStoresByBranch: {} },
  });
  assert.equal(status.tone, "amber");
  assert.match(status.label, /Sedang dinilai/);
  assert.match(status.detail, /10\.10 WIB/);
});

test("decided with qualifying stores is red for HO and for the affected branch", () => {
  const assessment = summarizeEarthquakeAssessment(decided([{ cabang: "LAMPUNG" }, { cabang: "SIDOARJO" }]));
  const national = deriveQuakeCardStatus({ magnitude: 5.1, assessment });
  assert.deepEqual([national.tone, national.count], ["red", 2]);
  const lampung = deriveQuakeCardStatus({ magnitude: 5.1, assessment, branch: "Lampung" });
  assert.deepEqual([lampung.tone, lampung.count], ["red", 1]);
  assert.match(lampung.label, /1 toko perlu diperiksa/);
});

test("decided without stores in the user's branch is green for that branch", () => {
  const assessment = summarizeEarthquakeAssessment(decided([{ cabang: "LAMPUNG" }]));
  const jember = deriveQuakeCardStatus({ magnitude: 5.1, assessment, branch: "JEMBER" });
  assert.equal(jember.tone, "green");
  assert.match(jember.label, /Tidak ada toko .*cabang Anda/);
});

test("decided with an empty result is green", () => {
  const status = deriveQuakeCardStatus({ magnitude: 4.4, assessment: summarizeEarthquakeAssessment(decided([])) });
  assert.equal(status.tone, "green");
});

test("M4,0 and above without any recorded assessment is amber, not red", () => {
  const status = deriveQuakeCardStatus({ magnitude: 4.8, assessment: summarizeEarthquakeAssessment(undefined) });
  assert.equal(status.tone, "amber");
  assert.match(status.label, /Belum ada hasil penilaian/);
});

test("WIB formatting uses Asia/Jakarta, not the machine clock", () => {
  assert.equal(formatWibDateTime("2026-11-30T12:28:04.000Z"), "30 Nov 2026, 19.28 WIB");
  assert.equal(formatWibDateTime("not a date"), "-");
});

test("card uses incident tokens and never hardcoded brand red", () => {
  const html = renderToStaticMarkup(
    <LatestQuakeCard
      quake={{ magnitude: 3.2, title: "Lombok Barat", time: "02 Des 2026 04:46:19 WIB", depth: "12 km" }}
      status={deriveQuakeCardStatus({ magnitude: 3.2, assessment: summarizeEarthquakeAssessment(undefined) })}
    />
  );
  assert.match(html, /incident-green/);
  assert.doesNotMatch(html, /#D9272E/i);
  assert.match(html, /Cukup dipantau/);
});

test("dashboard renders LatestQuakeCard instead of the hardcoded red block", () => {
  const page = fs.readFileSync(path.join(process.cwd(), "app/(siaga)/page.tsx"), "utf8");
  assert.match(page, /<LatestQuakeCard\b/);
  assert.doesNotMatch(page, /Toko dalam pantauan/);
  assert.doesNotMatch(page, /bg-\[#F59E0B\]\/10 text-\[#F59E0B\]/);
  assert.doesNotMatch(page, /• \{inc\.date\}/);
});
