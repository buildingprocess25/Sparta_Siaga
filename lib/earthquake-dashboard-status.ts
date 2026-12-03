// Dashboard colour for the latest earthquake, following the 6 November 2026 decision:
// below M4,0 is monitoring only; from M4,0 the V1 + MMI assessment decides.
// Red/amber/green therefore always match whether notifications and reports were issued.

export type AssessmentWorkflowStatus = "NOT_RECORDED" | "WAITING_WINDOW" | "DECIDED" | "FINALIZED";

export interface EarthquakeAssessmentSummary {
  workflowStatus: AssessmentWorkflowStatus;
  deadlineAt: string | null;
  totalQualifyingStores: number;
  /** Keyed by upper-cased branch name (or branch code when the master stage stores one). */
  qualifyingStoresByBranch: Record<string, number>;
}

export type QuakeCardTone = "red" | "amber" | "green";

export interface QuakeCardStatus {
  tone: QuakeCardTone;
  label: string;
  detail: string;
  count: number;
}

const MIN_ASSESSED_MAGNITUDE = 4.0;

const normalizeBranch = (value: string | null | undefined) => (value ?? "").trim().toUpperCase();

/** Reduces `earthquake_events.raw_metadata` to counts the dashboard may show. */
export function summarizeEarthquakeAssessment(rawMetadata: unknown): EarthquakeAssessmentSummary {
  const workflow = (rawMetadata as { v1_mmi_workflow?: Record<string, unknown> } | null | undefined)?.v1_mmi_workflow;
  const status = workflow?.status;
  if (status !== "WAITING_WINDOW" && status !== "DECIDED" && status !== "FINALIZED") {
    return { workflowStatus: "NOT_RECORDED", deadlineAt: null, totalQualifyingStores: 0, qualifyingStoresByBranch: {} };
  }

  const stores = ((workflow?.decision as { qualifyingStores?: unknown[] } | undefined)?.qualifyingStores ?? []) as Array<{
    cabang?: string | null;
    branch_code?: string | null;
  }>;
  const byBranch: Record<string, number> = {};
  for (const store of status === "WAITING_WINDOW" ? [] : stores) {
    const key = normalizeBranch(store.cabang || store.branch_code);
    if (key) byBranch[key] = (byBranch[key] ?? 0) + 1;
  }

  return {
    workflowStatus: status,
    deadlineAt: typeof workflow?.deadline_at === "string" ? workflow.deadline_at : null,
    totalQualifyingStores: Object.values(byBranch).reduce((sum, n) => sum + n, 0),
    qualifyingStoresByBranch: byBranch,
  };
}

/**
 * @param branch The viewer's branch. Omit for HO/Admin, who see the national result.
 */
export function deriveQuakeCardStatus(params: {
  magnitude: number;
  assessment: EarthquakeAssessmentSummary;
  branch?: string | null;
}): QuakeCardStatus {
  const { magnitude, assessment } = params;
  const branch = normalizeBranch(params.branch);

  if (!Number.isFinite(magnitude) || magnitude < MIN_ASSESSED_MAGNITUDE) {
    return {
      tone: "green",
      label: "Cukup dipantau",
      detail: "Gempa di bawah M4,0 tidak memicu pemeriksaan toko.",
      count: 0,
    };
  }

  if (assessment.workflowStatus === "NOT_RECORDED") {
    return {
      tone: "amber",
      label: "Belum ada hasil penilaian",
      detail: "Penilaian V1 + MMI untuk gempa ini belum tercatat.",
      count: 0,
    };
  }

  if (assessment.workflowStatus === "WAITING_WINDOW") {
    const deadline = formatWibTime(assessment.deadlineAt);
    return {
      tone: "amber",
      label: "Sedang dinilai",
      detail: deadline ? `Keputusan paling lambat ${deadline}.` : "Menunggu data intensitas resmi (maksimal 10 menit).",
      count: 0,
    };
  }

  const count = branch ? assessment.qualifyingStoresByBranch[branch] ?? 0 : assessment.totalQualifyingStores;
  if (count > 0) {
    return {
      tone: "red",
      label: `${count} toko perlu diperiksa`,
      detail: branch
        ? "Notifikasi dan laporan pemeriksaan sudah terbit untuk cabang Anda. Kondisi fisik dipastikan lewat pemeriksaan lapangan."
        : "Notifikasi dan laporan pemeriksaan sudah terbit. Kondisi fisik dipastikan lewat pemeriksaan lapangan.",
      count,
    };
  }

  return {
    tone: "green",
    label: branch ? "Tidak ada toko yang perlu diperiksa di cabang Anda" : "Tidak ada toko yang perlu diperiksa",
    detail: "Hasil penilaian V1 + MMI kosong. Gempa cukup dipantau.",
    count: 0,
  };
}

const WIB = "Asia/Jakarta";

export function formatWibDateTime(value: string | null | undefined): string {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return "-";
  const day = date.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: WIB });
  return `${day}, ${formatWibTime(value)}`;
}

export function formatWibTime(value: string | null | undefined): string {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: WIB })
    .formatToParts(date);
  const hour = parts.find((p) => p.type === "hour")?.value ?? "00";
  const minute = parts.find((p) => p.type === "minute")?.value ?? "00";
  return `${hour}.${minute} WIB`;
}
