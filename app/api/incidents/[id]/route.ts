import { NextResponse } from "next/server";
import {
  dbGetIncidentById,
  dbUpdateIncident,
  dbDeleteIncident,
} from "@/lib/incident-db";
import { getSessionUser } from "@/lib/auth";
import { checkUserPermission, getExpectedSpecialistRole } from "@/lib/permission-service";
import { canAccessReportAsync } from "@/lib/report-access-policy";
import { samePortalBranch } from "@/lib/sparta-master-sync";
import { effectiveBranchValue } from "@/lib/sparta-rollout";
import { IncidentRecord } from "@/types/incident";

type RouteContext = { params: Promise<{ id: string }> };

const PROTECTED_WORKFLOW_FIELDS = [
  "status",
  "progress",
  "verification",
  "closedAt",
  "closed_at",
  "reportOrigin",
  "branch",
  "branchCode",
  "tkpType",
  "storeId",
  "locationKind",
  "locationId",
  "primaryPicUserId",
  "externalWorkId",
  "externalSystem",
  "externalWorkStatus",
  "externalSyncedAt",
  "fieldPhotos",
  "completionApprovalStatus",
  "affectedStores",
  "timeline",
] as const;

const TERMINAL_INCIDENT_STATUSES = [
  "closed",
  "resolved",
  "archived",
  "confirmed_safe",
  "rejected_invalid",
  "expired_unhandled",
] as const;

export async function GET(request: Request, { params }: RouteContext) {
  try {
    const sessionUser = await getSessionUser(request);
    if (!sessionUser) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const incident = await dbGetIncidentById(id);
    if (!incident) {
      return NextResponse.json({ error: "Laporan tidak ditemukan" }, { status: 404 });
    }

    // Role-based visibility
    const canView = await canAccessReportAsync(sessionUser, incident);
    if (!canView) {
      return NextResponse.json({ error: "Unauthorized: Akses laporan ditolak." }, { status: 403 });
    }

    return NextResponse.json({ data: incident });
  } catch (err) {
    console.error("[GET /api/incidents/:id]", err);
    return NextResponse.json({ error: "Gagal memuat laporan" }, { status: 500 });
  }
}

export async function PATCH(request: Request, { params }: RouteContext) {
  try {
    const sessionUser = await getSessionUser(request);
    if (!sessionUser) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (sessionUser.scope === "HO") {
      return NextResponse.json(
        { error: "Forbidden: Akun Head Office hanya memiliki hak akses baca (read-only).", code: "HO_READ_ONLY" },
        { status: 403 }
      );
    }

    if (sessionUser.systemRole === "ADMIN") {
      return NextResponse.json(
        {
          error: "Forbidden: System Administrator tidak berwenang melakukan mutasi operasional laporan (Zero Operational Bypass).",
          code: "ADMIN_OPERATIONAL_BYPASS_BLOCKED",
        },
        { status: 403 }
      );
    }

    const { id } = await params;
    const incident = await dbGetIncidentById(id);
    if (!incident) {
      return NextResponse.json({ error: "Laporan tidak ditemukan" }, { status: 404 });
    }

    const patch = (await request.json()) as Record<string, unknown>;
    if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
      return NextResponse.json(
        { error: "Format payload tidak valid.", code: "INVALID_PAYLOAD" },
        { status: 400 }
      );
    }

    const blockedFields = PROTECTED_WORKFLOW_FIELDS.filter((field) => patch[field] !== undefined);
    if (blockedFields.length > 0) {
      return NextResponse.json(
        {
          error: "Mutasi field status/progres/verifikasi melalui PATCH tidak diizinkan. Gunakan endpoint workflow resmi.",
          code: "PROTECTED_WORKFLOW_FIELD_MUTATION",
          blockedFields,
        },
        { status: 403 }
      );
    }

    if (patch.targetCompletionDate === undefined) {
      return NextResponse.json(
        {
          error: "Tidak ada field yang diizinkan untuk diperbarui melalui PATCH.",
          code: "NO_ALLOWED_PATCH_FIELDS",
        },
        { status: 400 }
      );
    }

    if ((TERMINAL_INCIDENT_STATUSES as readonly string[]).includes(incident.status)) {
      return NextResponse.json(
        {
          error: `Laporan dengan status '${incident.status}' tidak dapat diubah lagi.`,
          code: "TERMINAL_REPORT_STATUS",
        },
        { status: 422 }
      );
    }

    if (!await samePortalBranch(effectiveBranchValue(sessionUser), effectiveBranchValue(incident))) {
      return NextResponse.json(
        {
          error: `Aksi hanya berlaku untuk cabang sendiri (${sessionUser.branch || "N/A"}), bukan ${incident.branch}.`,
          code: "BRANCH_SCOPE_VIOLATION",
        },
        { status: 403 }
      );
    }

    const expectedRole = getExpectedSpecialistRole(incident);
    const userRoleStr = (sessionUser.role || "").toLowerCase();
    const isTechnicalOfficer =
      userRoleStr === expectedRole || incident.primaryPicUserId === sessionUser.id;
    if (!isTechnicalOfficer) {
      return NextResponse.json(
        {
          error: `Forbidden: Pengisian target selesai hanya dapat dilakukan oleh spesialis ${expectedRole.toUpperCase()} atau PIC resmi laporan ini.`,
          code: "ROLE_LOCATION_MISMATCH",
        },
        { status: 403 }
      );
    }

    const permCheck = await checkUserPermission({
      user: sessionUser,
      permission: "REPORT_UPDATE_PROGRESS",
      report: incident,
    });
    if (!permCheck.authorized) {
      return NextResponse.json(
        { error: permCheck.reason || "Unauthorized", code: "FORBIDDEN" },
        { status: 403 }
      );
    }

    let completedAtIso: string | undefined;
    if (patch.targetCompletionDate) {
      const parsedDate = new Date(String(patch.targetCompletionDate));
      if (isNaN(parsedDate.getTime())) {
        return NextResponse.json(
          { error: "Format targetCompletionDate tidak valid.", code: "INVALID_DATE" },
          { status: 400 }
        );
      }
      completedAtIso = parsedDate.toISOString();
    }

    const existingTicket = incident.maintenanceTicket || { ticketId: `TCK-${id}` };
    const updatedTicket = {
      ...existingTicket,
      completedAt: completedAtIso,
    };

    try {
      const { getDbPool } = await import("@/lib/db");
      await getDbPool().query(
        "UPDATE report_estimation_routes SET completed_at = $1 WHERE report_id = $2",
        [updatedTicket.completedAt || null, id]
      );
    } catch (e) {
      console.warn("[PATCH /api/incidents/:id] Sync estimation completed_at warning:", e);
    }

    const nowWib = new Date().toLocaleString("id-ID", { timeZone: "Asia/Jakarta" }) + " WIB";
    const targetLabel = updatedTicket.completedAt
      ? new Date(updatedTicket.completedAt).toLocaleDateString("id-ID", {
          day: "numeric",
          month: "long",
          year: "numeric",
        })
      : "Belum Ditentukan";

    const safeUpdate: Partial<IncidentRecord> = {
      maintenanceTicket: updatedTicket,
      timeline: [
        ...(incident.timeline || []),
        {
          stage: "Target Selesai",
          label: `Target penyelesaian disetel ke ${targetLabel} oleh ${sessionUser.name}`,
          timestamp: nowWib,
          actor: sessionUser.name,
        },
      ],
    };

    const updated = await dbUpdateIncident(id, safeUpdate);
    return NextResponse.json({ data: updated });
  } catch (err) {
    console.error("[PATCH /api/incidents/:id]", err);
    return NextResponse.json({ error: "Gagal memperbarui laporan" }, { status: 500 });
  }
}

export async function DELETE(request: Request, { params }: RouteContext) {
  try {
    const sessionUser = await getSessionUser(request);
    if (!sessionUser) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    
    const { id } = await params;
    const incident = await dbGetIncidentById(id);
    if (!incident) {
      return NextResponse.json({ error: "Laporan tidak ditemukan" }, { status: 404 });
    }

    // Only HO Admin or GM should probably delete, but we'll use act for now or a custom check.
    // The instruction says "Close: TBD / deny for now. Do not invent Close permission."
    // Let's just fail closed for DELETE unless it's ho_admin for safety.
    if (sessionUser.systemRole !== "ADMIN") {
      return NextResponse.json({ error: "Hanya Administrator yang dapat menghapus laporan" }, { status: 403 });
    }

    const deleted = await dbDeleteIncident(id);
    return NextResponse.json({ data: { success: true, id } });
  } catch (err) {
    console.error("[DELETE /api/incidents/:id]", err);
    return NextResponse.json({ error: "Gagal menghapus laporan" }, { status: 500 });
  }
}
