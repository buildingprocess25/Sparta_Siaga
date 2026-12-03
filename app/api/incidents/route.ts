import { NextResponse } from "next/server";
import { dbGetAllIncidents, dbCreateIncident, dbGetIncidentById } from "@/lib/incident-db";
import { IncidentRecord, isActiveStatus, isHistoryStatus } from "@/types/incident";
import { getSessionUser } from "@/lib/auth";
import { ReportDistributionService } from "@/lib/distribution-service";
import { canAccessReport } from "@/lib/report-access-policy";
import { isReportVisibleToHo } from "@/lib/report-permissions";
import { checkUserPermission } from "@/lib/permission-service";
import { samePortalBranch } from "@/lib/sparta-master-sync";
import { effectiveBranchValue } from "@/lib/sparta-rollout";
import { lookupReportLocation } from "@/lib/report-location-guard";
import { getDbPool } from "@/lib/db";

export async function GET(request: Request) {
  try {
    const sessionUser = await getSessionUser(request);
    if (!sessionUser) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const incidents = await dbGetAllIncidents();

    // Check if user has global read override REPORT_VIEW_ALL
    let hasGlobalViewOverride = false;
    if (sessionUser.systemRole !== "ADMIN" && sessionUser.scope !== "HO" && sessionUser.id) {
      const permCheck = await checkUserPermission({
        user: sessionUser,
        permission: "REPORT_VIEW_ALL",
      });
      hasGlobalViewOverride = permCheck.authorized;
    }

    let url: URL | null = null;
    if (request?.url) {
      try {
        url = new URL(request.url);
      } catch {}
    }
    const statusParam = url?.searchParams.get("status");

    let filteredIncidents = incidents.filter((inc) => {
      if (inc.id.startsWith("INC-TEST-")) return false;
      if (sessionUser.systemRole === "ADMIN") return true;
      if (hasGlobalViewOverride) {
        return canAccessReport(sessionUser, inc) || isReportVisibleToHo(inc);
      }
      return canAccessReport(sessionUser, inc);
    });

    if (statusParam === "active") {
      filteredIncidents = filteredIncidents.filter(
        (inc) => isActiveStatus(inc.status)
      );
    } else if (statusParam === "history" || statusParam === "closed") {
      filteredIncidents = filteredIncidents.filter(
        (inc) => isHistoryStatus(inc.status)
      );
    }

    return NextResponse.json({ data: filteredIncidents });
  } catch (err) {
    console.error("[GET /api/incidents]", err);
    return NextResponse.json(
      { error: "Gagal memuat data laporan" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const sessionUser = await getSessionUser(request);
    if (!sessionUser) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // System Administrator tidak boleh membuat laporan operasional (khusus audit & administrasi teknis)
    if (sessionUser.systemRole === "ADMIN") {
      return NextResponse.json(
        {
          error: "Forbidden: Akun System Administrator tidak diizinkan membuat laporan operasional.",
          code: "ADMIN_OPERATIONAL_BYPASS_BLOCKED",
        },
        { status: 403 }
      );
    }

    if (sessionUser.scope === "HO") {
      return NextResponse.json(
        {
          error: "Forbidden: Pengguna HO hanya memiliki hak akses baca (read-only).",
          code: "HO_READ_ONLY",
        },
        { status: 403 }
      );
    }

    if (sessionUser.role === "tim_toko" || (sessionUser as any).businessRole === "tim_toko") {
      return NextResponse.json(
        {
          error: "Pelaporan mandiri oleh Tim Toko saat ini dinonaktifkan sementara. Laporan ditangani langsung melalui tim operasional cabang (BMS/BES).",
          code: "STORE_SELF_REPORT_DISABLED",
        },
        { status: 403 }
      );
    }

    const body: IncidentRecord = await request.json();
    if (!body.id || !body.disasterType || !body.storeId || !body.branch) {
      return NextResponse.json(
        { error: "Data laporan tidak lengkap (id, disasterType, storeId, branch wajib diisi)" },
        { status: 400 }
      );
    }

    // 1. Guard against unauthorized overwrite / ID collision
    const existingIncident = await dbGetIncidentById(body.id);
    if (existingIncident) {
      return NextResponse.json(
        {
          error: "Conflict: Laporan dengan ID tersebut sudah terdaftar di sistem. Pembuatan laporan baru tidak boleh menggunakan ID yang sudah ada.",
          code: "INCIDENT_ID_CONFLICT",
        },
        { status: 409 }
      );
    }

    // 2. Validate initial lifecycle state server-side
    const VALID_INITIAL_STATUSES = new Set([
      "pending_confirmation",
      "verifying",
      "investigating",
      "draft",
    ]);

    if (body.status && !VALID_INITIAL_STATUSES.has(body.status)) {
      return NextResponse.json(
        {
          error: `Bad Request: Status awal '${body.status}' tidak valid. Laporan baru tidak dapat langsung melewati tahapan verifikasi atau approval.`,
          code: "INVALID_INITIAL_STATUS",
        },
        { status: 400 }
      );
    }

    if (typeof body.progress === "number" && body.progress !== 0) {
      return NextResponse.json(
        {
          error: "Bad Request: Progres laporan baru harus bernilai 0.",
          code: "INVALID_INITIAL_PROGRESS",
        },
        { status: 400 }
      );
    }

    body.status = body.status || "pending_confirmation";
    body.progress = 0;

    const r = (sessionUser.role || "").toLowerCase();
    const isBMM = r === "bm";
    const isBMS = r === "bms";
    const isBES = r === "bes";
    const isBBS = r === "bbs";

    // 3. Reject unknown or unauthorized roles explicitly
    if (!isBMM && !isBMS && !isBES && !isBBS) {
      return NextResponse.json(
        {
          error: "Akses ditolak: Peran pengguna tidak memiliki hak untuk membuat laporan kejadian baru. Hanya BMS (Toko), BES (DC), BBS (Gedung/Kantor), dan BnM Manajer cabang terkait yang berwenang.",
          code: "UNAUTHORIZED_REPORT_CREATOR_ROLE",
        },
        { status: 403 }
      );
    }

    const isDcReport =
      body.tkpType === "dc" ||
      (body.tkpType as string) === "DC" ||
      body.locationKind === "FACILITY" ||
      (body.storeId && (body.storeId.startsWith("FACILITY:") || body.storeId.startsWith("FAC-") || body.storeId.startsWith("DC-")));

    const isBuildingReport =
      body.tkpType === "building" ||
      (body.locationKind as string) === "BUILDING" ||
      (body.storeId && (body.storeId.startsWith("KANTOR-") || body.storeId.startsWith("BLD-") || body.storeId.startsWith("OFFICE-")));

    const isStoreReport = !isDcReport && !isBuildingReport;

    // 4. Validate explicit facility-role mapping
    if (isStoreReport) {
      if (isBES) {
        return NextResponse.json(
          {
            error: "Akses ditolak: Petugas BES tidak berwenang membuat laporan untuk Toko.",
            code: "BES_STORE_REPORT_FORBIDDEN",
          },
          { status: 403 }
        );
      }
      if (isBBS) {
        return NextResponse.json(
          {
            error: "Akses ditolak: Petugas BBS tidak berwenang membuat laporan untuk Toko.",
            code: "BBS_STORE_REPORT_FORBIDDEN",
          },
          { status: 403 }
        );
      }
      if (!isBMS && !isBMM) {
        return NextResponse.json(
          {
            error: "Akses ditolak: Hanya BMS cabang terkait yang berwenang membuat laporan untuk Toko.",
            code: "BMS_STORE_REQUIRED",
          },
          { status: 403 }
        );
      }
    } else if (isDcReport) {
      if (isBMS) {
        return NextResponse.json(
          {
            error: "Akses ditolak: Petugas BMS tidak berwenang membuat laporan untuk Fasilitas/DC.",
            code: "BMS_FACILITY_REPORT_FORBIDDEN",
          },
          { status: 403 }
        );
      }
      if (isBBS) {
        return NextResponse.json(
          {
            error: "Akses ditolak: Petugas BBS tidak berwenang membuat laporan untuk Fasilitas/DC.",
            code: "BBS_FACILITY_REPORT_FORBIDDEN",
          },
          { status: 403 }
        );
      }
      if (!isBES && !isBMM) {
        return NextResponse.json(
          {
            error: "Akses ditolak: Hanya BES cabang terkait yang berwenang membuat laporan untuk Fasilitas/DC.",
            code: "BES_FACILITY_REQUIRED",
          },
          { status: 403 }
        );
      }
    } else if (isBuildingReport) {
      if (isBMS) {
        return NextResponse.json(
          {
            error: "Akses ditolak: Petugas BMS tidak berwenang membuat laporan untuk Gedung/Kantor Cabang.",
            code: "BMS_OFFICE_REPORT_FORBIDDEN",
          },
          { status: 403 }
        );
      }
      if (isBES) {
        return NextResponse.json(
          {
            error: "Akses ditolak: Petugas BES tidak berwenang membuat laporan untuk Gedung/Kantor Cabang.",
            code: "BES_OFFICE_REPORT_FORBIDDEN",
          },
          { status: 403 }
        );
      }
      if (!isBBS && !isBMM) {
        return NextResponse.json(
          {
            error: "Akses ditolak: Hanya BBS cabang terkait yang berwenang membuat laporan untuk Gedung/Kantor Cabang.",
            code: "BBS_OFFICE_REQUIRED",
          },
          { status: 403 }
        );
      }
    }

    if (body.disasterType === "strong_wind") {
      return NextResponse.json(
        {
          error: "Kategori Angin Kencang dialihkan ke Hujan Lebat/Badai untuk pembuatan laporan baru.",
          code: "STRONG_WIND_MERGED",
        },
        { status: 400 }
      );
    }

    // Store and DC reports take their branch from master, never from the request body.
    // Building/office reports have no master table yet and keep the request-branch check below.
    if (!isBuildingReport) {
      const master = await lookupReportLocation(
        getDbPool(),
        isDcReport ? "FACILITY" : "STORE",
        body.locationId || body.storeId
      );
      if (!master) {
        return NextResponse.json(
          {
            error: "Lokasi laporan tidak ditemukan di master toko/DC. Pilih lokasi dari daftar yang tersedia.",
            code: "LOCATION_NOT_IN_MASTER",
          },
          { status: 422 }
        );
      }
      if (!await samePortalBranch(effectiveBranchValue(master), effectiveBranchValue(sessionUser))) {
        return NextResponse.json(
          {
            error: "Unauthorized: Lokasi ini milik cabang lain. Laporan hanya dapat dibuat untuk lokasi di cabang Anda.",
            code: "LOCATION_BRANCH_MISMATCH",
          },
          { status: 403 }
        );
      }
      body.branch = master.branch ?? body.branch;
      if (master.branchCode) body.branchCode = master.branchCode;
    }

    if (!await samePortalBranch(effectiveBranchValue(body), effectiveBranchValue(sessionUser))) {
      return NextResponse.json(
        { error: "Unauthorized: Tidak dapat membuat laporan untuk cabang lain" },
        { status: 403 }
      );
    }

    // Default dates if omitted
    if (!body.date) {
      body.date = body.createdAt || new Date().toISOString();
    }

    // TASK T05E: Enforce manual origin for reports submitted through user endpoint.
    // Untrusted user input must never be allowed to claim "automatic" origin.
    body.reportOrigin = "manual";

    // Phase 2: Automated Concurrency-Safe Reconciliation for Earthquake Reports
    if (body.disasterType === "earthquake") {
      const { reconcileManualEarthquakeSubmission } = await import("@/lib/earthquake-reconciliation");
      const recResult = await reconcileManualEarthquakeSubmission({
        sessionUser,
        body,
      });

      // Trigger distribution (Email/WA) for the reconciled incident
      await ReportDistributionService.distributeReport(recResult.incident.id, recResult.incident.branch, recResult.incident);

      const statusCode = recResult.outcome === "merged_into_existing" ? 200 : 201;
      return NextResponse.json(
        {
          data: recResult.incident,
          reconciliation: recResult.outcome,
          canonicalEventId: recResult.canonicalEventId,
          candidateCount: recResult.candidateCount,
        },
        { status: statusCode }
      );
    }

    const created = await dbCreateIncident(body);

    // Trigger distribution (Email/WA)
    await ReportDistributionService.distributeReport(created.id, created.branch, created);

    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    console.error("[POST /api/incidents]", err);
    return NextResponse.json(
      { error: "Gagal membuat laporan baru" },
      { status: 500 }
    );
  }
}
