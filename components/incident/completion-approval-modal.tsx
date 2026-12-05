"use client";

import React, { useState, useEffect } from "react";
import { AppDialog } from "@/components/shared/app-dialog";
import { IncidentRecord } from "@/types/incident";
import { UserIdentity } from "@/lib/identity";
import { CompletionApprovalCard } from "./completion-approval-card";
import { ExistingStorePhotos } from "./existing-store-photos";
import {
  ApprovalRouteResolution,
  CompletionApprovalRecord,
  CompletionApprovalHistoryRecord,
} from "@/lib/completion-approval-service";
import { Loader2, X } from "lucide-react";
import { withAppBasePath } from "@/lib/app-base-path";

interface CompletionApprovalModalProps {
  incident: IncidentRecord | null;
  isOpen: boolean;
  onClose: () => void;
  onUpdated?: () => void | Promise<void>;
}

export function CompletionApprovalModal({
  incident,
  isOpen,
  onClose,
  onUpdated,
}: CompletionApprovalModalProps) {
  const [identity, setIdentity] = useState<UserIdentity | null>(null);
  const [approval, setApproval] = useState<CompletionApprovalRecord | null>(null);
  const [approvalRoute, setApprovalRoute] = useState<ApprovalRouteResolution | null>(null);
  const [approvalHistory, setApprovalHistory] = useState<CompletionApprovalHistoryRecord[]>([]);
  const [physicalProgress, setPhysicalProgress] = useState(0);
  const [hasFinalEvidence, setHasFinalEvidence] = useState(false);
  const [hasMilestoneSt, setHasMilestoneSt] = useState(false);
  const [workflowPermissions, setWorkflowPermissions] = useState<{
    canSubmitCompletion: boolean;
    submitCompletionReason?: string;
    canApproveCoordinator: boolean;
    approveCoordinatorReason?: string;
    canFinalApprove?: boolean;
    finalApproveReason?: string;
    canClose: boolean;
    closeReason?: string;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);

  const refreshApprovalData = async () => {
    if (!incident) return;
    setLoading(true);
    setLoadError(false);
    try {
      const [identityRes, permRes, compRes, progRes] = await Promise.all([
        fetch(withAppBasePath("/api/auth/me"), { cache: "no-store" }),
        fetch(withAppBasePath(`/api/incidents/${encodeURIComponent(incident.id)}/permissions`), { cache: "no-store" }),
        fetch(withAppBasePath(`/api/incidents/${encodeURIComponent(incident.id)}/completion`), { cache: "no-store" }),
        fetch(withAppBasePath(`/api/incidents/${encodeURIComponent(incident.id)}/progress`), { cache: "no-store" }),
      ]);

      const [identityJson, permJson, compJson, progJson] = await Promise.all([
        identityRes.ok ? identityRes.json() : null,
        permRes.ok ? permRes.json() : null,
        compRes.ok ? compRes.json() : null,
        progRes.ok ? progRes.json() : null,
      ]);

      if (identityJson) {
        setIdentity(identityJson.user || identityJson);
      }
      if (permJson?.data) {
        setWorkflowPermissions(permJson.data);
      }
      if (compJson?.data) {
        setApproval(compJson.data.approval || null);
        setApprovalRoute(compJson.data.route || null);
        setApprovalHistory(compJson.data.history || []);
      }
      if (progJson?.data) {
        setPhysicalProgress(Number(progJson.data.latestProgress) || 0);
      }
      setHasFinalEvidence(Boolean(progJson?.data?.hasFinalEvidence || compJson?.data?.hasFinalEvidence));
      setHasMilestoneSt(Boolean(compJson?.data?.hasMilestoneSt || progJson?.data?.hasMilestoneSt));
    } catch (err) {
      console.error("[CompletionApprovalModal] Gagal memuat data persetujuan:", err);
      setLoadError(true);
    } finally {
      setLoadedId(incident.id);
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && incident) {
      void refreshApprovalData();
    }
  }, [isOpen, incident?.id]);

  if (!isOpen || !incident) return null;

  // The title names the current stage, not the viewer's role, so a BM opening a report that still
  // waits for the coordinator is not told it is in final approval.
  const stage = approval?.status;
  const title =
    stage === "WAITING_MANAGER_APPROVAL"
      ? "Persetujuan Akhir BnM Manajer"
      : stage === "APPROVED_PENDING_CLOSE"
      ? "Penutupan Laporan (Case Close)"
      : stage === "WAITING_COORDINATOR_APPROVAL"
      ? "Review Serah Terima Koordinator"
      : "Serah Terima Pekerjaan";
  const reportNumber = incident.maintenanceTicket?.ticketId || incident.id;

  return (
    <AppDialog open={isOpen} onClose={onClose} title={title} className="sm:!max-w-3xl">
      <div className="flex flex-col w-full max-h-[85vh] bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3 className="font-bold text-base text-slate-900 dark:text-white">{title}</h3>
            <p className="text-sm text-slate-700 dark:text-slate-300 mt-0.5 truncate">
              {incident.storeName} · Cabang {incident.branch}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono break-all">No. laporan {reportNumber}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="shrink-0 w-10 h-10 -mr-2 -mt-1 rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 dark:hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 sm:p-6 overflow-y-auto overscroll-contain flex-1 min-h-0 space-y-4">
          {loadedId !== incident.id ? (
            <p role="status" className="py-10 text-center text-sm text-slate-600 dark:text-slate-300 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              Memuat status persetujuan...
            </p>
          ) : loadError ? (
            <div role="alert" className="py-8 text-center space-y-3">
              <p className="text-sm text-red-700 dark:text-red-300">Status persetujuan gagal dimuat.</p>
              <button
                type="button"
                disabled={loading}
                onClick={() => void refreshApprovalData()}
                className="min-h-[44px] px-4 text-sm font-semibold rounded-xl border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Coba lagi
              </button>
            </div>
          ) : (
          <CompletionApprovalCard
            incident={incident}
            approval={approval}
            route={approvalRoute}
            history={approvalHistory}
            latestProgress={physicalProgress}
            hasFinalEvidence={hasFinalEvidence}
            hasMilestoneSt={hasMilestoneSt}
            userRole={identity?.role}
            userBranch={identity?.branch}
            userSystemRole={identity?.systemRole}
            canSubmitCompletion={Boolean(workflowPermissions?.canSubmitCompletion)}
            submitCompletionReason={workflowPermissions?.submitCompletionReason}
            canApproveCoordinator={Boolean(workflowPermissions?.canApproveCoordinator)}
            approveCoordinatorReason={workflowPermissions?.approveCoordinatorReason}
            canFinalApprove={Boolean(workflowPermissions?.canFinalApprove ?? workflowPermissions?.canClose)}
            finalApproveReason={workflowPermissions?.finalApproveReason ?? workflowPermissions?.closeReason}
            canClose={Boolean(workflowPermissions?.canClose)}
            closeReason={workflowPermissions?.closeReason}
            readOnly={identity?.systemRole === "ADMIN"}
            referencePhotos={<ExistingStorePhotos reportId={incident.id} compact />}
            onRefresh={() => {
              void refreshApprovalData();
              void onUpdated?.();
            }}
          />
          )}
        </div>
      </div>
    </AppDialog>
  );
}
