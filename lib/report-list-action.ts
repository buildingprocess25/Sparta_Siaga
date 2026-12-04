import type { IncidentRecord } from "@/types/incident";

export type ReportListActionKey =
  | "INSPECT"
  | "REVISE_INSPECTION"
  | "BM_DECISION"
  | "HANDLE_DAMAGE"
  | "UPDATE_PROGRESS"
  | "SUBMIT_COMPLETION"
  | "REVISE_COMPLETION"
  | "REVIEW_COORDINATOR"
  | "FINAL_APPROVAL"
  | "CASE_CLOSE";

export interface ReportListViewer {
  role?: string | null;
  branch?: string | null;
  branchCode?: string | null;
  systemRole?: string | null;
  scope?: string | null;
}

export interface ReportListAction {
  key: ReportListActionKey;
  label: string;
  /** Which modal the list opens for this action. */
  target: "verification" | "progress" | "approval";
  canAct: boolean;
  /** Short line shown in place of the button when the viewer cannot act, e.g. "Menunggu BMC". */
  waitingFor: string;
  /** Longer explanation for the tooltip and screen readers. */
  reason?: string;
}

const TERMINAL = ["closed", "resolved", "archived", "confirmed_safe", "rejected_invalid", "expired_unhandled"];

/**
 * The single action a report row offers. In the handover stage the approval record decides whose
 * turn it is (the server checks the same record), so the row never disagrees with the approval modal.
 */
export function resolveReportListAction(inc: IncidentRecord, viewer: ReportListViewer): ReportListAction | null {
  const isAdmin = viewer.systemRole === "ADMIN";
  if (viewer.scope === "HO" && !isAdmin) return null;
  if (TERMINAL.includes(inc.status) || inc.completionApprovalStatus === "CLOSED") return null;

  const role = (viewer.role || "").toLowerCase();
  const viewerCode = (viewer.branchCode || "").trim().toLowerCase();
  const reportCode = (inc.branchCode || "").trim().toLowerCase();
  const sameBranch =
    viewerCode && reportCode
      ? viewerCode === reportCode
      : Boolean(viewer.branch) && (viewer.branch || "").trim().toLowerCase() === (inc.branch || "").trim().toLowerCase();

  const tkp = (inc.tkpType || (inc.locationKind === "FACILITY" ? "dc" : "toko")).toLowerCase();
  const pic = tkp === "dc" ? "bes" : tkp === "building" ? "bbs" : "bms";
  const coordinator = tkp === "dc" ? "bec" : tkp === "building" ? "bbc" : "bmc";
  const roleLabel = (r: string) => (r === "bm" ? "BnM Manajer" : r.toUpperCase());

  const make = (
    key: ReportListActionKey,
    label: string,
    target: ReportListAction["target"],
    actor: string,
    waitingFor = `Menunggu ${roleLabel(actor)}`
  ): ReportListAction => {
    const canAct = !isAdmin && sameBranch && role === actor;
    const reason = isAdmin
      ? `System Admin hanya melihat. ${label} dilakukan oleh ${roleLabel(actor)} cabang ${inc.branch}.`
      : canAct
      ? undefined
      : `${label} dilakukan oleh ${roleLabel(actor)} cabang ${inc.branch}.`;
    return { key, label, target, canAct, waitingFor, reason };
  };

  switch (inc.completionApprovalStatus) {
    case "WAITING_COORDINATOR_APPROVAL":
      return make("REVIEW_COORDINATOR", "Review Serah Terima", "approval", coordinator);
    case "WAITING_MANAGER_APPROVAL":
      return make("FINAL_APPROVAL", "Persetujuan Akhir", "approval", "bm");
    case "APPROVED_PENDING_CLOSE":
      return make("CASE_CLOSE", "Case Close", "approval", "bm");
    case "REVISION_REQUIRED":
      return make("REVISE_COMPLETION", "Revisi Penyelesaian", "progress", pic);
  }

  const status = inc.status;
  if (["pending_confirmation", "verifying"].includes(status)) {
    return make("INSPECT", "Pemeriksaan Lapangan", "verification", pic);
  }
  if (status === "clarification_requested") {
    return make("REVISE_INSPECTION", "Revisi Pemeriksaan", "verification", pic);
  }
  if (status === "pending_bm_approval") {
    return make("BM_DECISION", "Konfirmasi BnM", "verification", "bm");
  }
  if (["confirmed_affected", "WAITING_ESTIMATION", "in_estimation", "awaiting_spk", "spk_issued"].includes(status)) {
    return make("HANDLE_DAMAGE", "Penanganan Kerusakan", "progress", pic);
  }
  if (["in_maintenance", "in_construction"].includes(status)) {
    if ((inc.progress ?? 0) < 100) return make("UPDATE_PROGRESS", "Update Progres", "progress", pic);
    return make("SUBMIT_COMPLETION", "Ajukan Penyelesaian", "progress", pic, `Menunggu pengajuan ${roleLabel(pic)}`);
  }
  if (status === "revision_requested") {
    return make("REVISE_COMPLETION", "Revisi Penyelesaian", "progress", pic);
  }
  // Reports from before the approval record existed.
  if (status === "awaiting_st") {
    return make("REVIEW_COORDINATOR", "Review Serah Terima", "approval", coordinator);
  }
  if (status === "pending_final_approval") {
    return make("FINAL_APPROVAL", "Persetujuan Akhir", "approval", "bm");
  }
  if (status === "approved_pending_close") {
    return make("CASE_CLOSE", "Case Close", "approval", "bm");
  }
  return null;
}
