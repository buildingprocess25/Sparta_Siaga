import assert from "node:assert/strict";
import test from "node:test";
import type { IncidentRecord } from "../types/incident";
import { resolveReportListAction, type ReportListViewer } from "../lib/report-list-action";
import { getStandardizedOperationalStatus } from "../lib/operational-status";

const report = (over: Partial<IncidentRecord>): IncidentRecord =>
  ({ id: "R1", branch: "BANDUNG", tkpType: "toko", status: "in_maintenance", progress: 100, ...over }) as IncidentRecord;
const viewer = (role: string, over: Partial<ReportListViewer> = {}): ReportListViewer => ({ role, branch: "BANDUNG", ...over });

// The report from the field test: status says "final approval", the approval record says "waiting for BMC".
const conflicting = report({ status: "pending_final_approval", completionApprovalStatus: "WAITING_COORDINATOR_APPROVAL" });

test("tahap serah terima mengikuti status persetujuan, bukan status laporan", () => {
  const bmc = resolveReportListAction(conflicting, viewer("bmc"));
  assert.equal(bmc?.label, "Review Serah Terima");
  assert.equal(bmc?.canAct, true, "BMC cabang yang sama bisa membuka review");
  assert.equal(bmc?.target, "approval");

  const bm = resolveReportListAction(conflicting, viewer("bm"));
  assert.equal(bm?.canAct, false);
  assert.equal(bm?.waitingFor, "Menunggu BMC");

  assert.equal(getStandardizedOperationalStatus(conflicting).key, "WAITING_COORDINATOR_APPROVAL");
});

test("BnM Manajer bertindak di persetujuan akhir dan case close", () => {
  const finalStage = report({ status: "pending_final_approval", completionApprovalStatus: "WAITING_MANAGER_APPROVAL" });
  assert.equal(resolveReportListAction(finalStage, viewer("bm"))?.label, "Persetujuan Akhir");
  assert.equal(resolveReportListAction(finalStage, viewer("bm"))?.canAct, true);
  assert.equal(resolveReportListAction(finalStage, viewer("bmc"))?.waitingFor, "Menunggu BnM Manajer");

  const close = report({ status: "approved_pending_close", completionApprovalStatus: "APPROVED_PENDING_CLOSE" });
  assert.equal(resolveReportListAction(close, viewer("bm"))?.label, "Case Close");
  assert.equal(resolveReportListAction(close, viewer("bm", { branch: "CIKOKOL" }))?.canAct, false, "cabang lain tidak bisa");
});

test("revisi dikembalikan ke PIC, DC memakai BES/BEC", () => {
  const revision = report({ status: "revision_requested", completionApprovalStatus: "REVISION_REQUIRED" });
  assert.equal(resolveReportListAction(revision, viewer("bms"))?.target, "progress");
  assert.equal(resolveReportListAction(revision, viewer("bmc"))?.waitingFor, "Menunggu BMS");

  const dc = report({ tkpType: "dc", status: "awaiting_st", completionApprovalStatus: "WAITING_COORDINATOR_APPROVAL" });
  assert.equal(resolveReportListAction(dc, viewer("bec"))?.canAct, true);
  assert.equal(resolveReportListAction(dc, viewer("bmc"))?.waitingFor, "Menunggu BEC");
});

test("System Admin hanya melihat, HO tidak diberi aksi, laporan selesai tanpa aksi", () => {
  const admin = resolveReportListAction(conflicting, viewer("bmc", { systemRole: "ADMIN" }));
  assert.equal(admin?.canAct, false);
  assert.equal(admin?.waitingFor, "Menunggu BMC");
  assert.equal(resolveReportListAction(conflicting, viewer("bm", { scope: "HO" })), null);
  assert.equal(resolveReportListAction(report({ status: "closed" }), viewer("bm")), null);
});

test("tahap sebelum serah terima tetap seperti sebelumnya", () => {
  const inspect = report({ status: "pending_confirmation", progress: 0 });
  assert.equal(resolveReportListAction(inspect, viewer("bms"))?.label, "Pemeriksaan Lapangan");
  assert.equal(resolveReportListAction(inspect, viewer("bm"))?.waitingFor, "Menunggu BMS");

  const bmDecision = report({ status: "pending_bm_approval", progress: 0 });
  assert.equal(resolveReportListAction(bmDecision, viewer("bm"))?.canAct, true);

  const working = report({ status: "in_maintenance", progress: 40 });
  assert.equal(resolveReportListAction(working, viewer("bms"))?.label, "Update Progres");

  const done = report({ status: "in_maintenance", progress: 100, completionApprovalStatus: "WAITING_PIC_SUBMISSION" });
  assert.equal(resolveReportListAction(done, viewer("bms"))?.label, "Ajukan Penyelesaian");
  assert.equal(resolveReportListAction(done, viewer("bmc"))?.waitingFor, "Menunggu pengajuan BMS");

  // Old reports without an approval record still follow the report status.
  assert.equal(resolveReportListAction(report({ status: "awaiting_st" }), viewer("bmc"))?.canAct, true);
  assert.equal(resolveReportListAction(report({ status: "pending_final_approval" }), viewer("bm"))?.canAct, true);
});
