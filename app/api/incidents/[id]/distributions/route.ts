import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { dbGetIncidentById } from "@/lib/incident-db";
import { canAccessReportAsync } from "@/lib/report-access-policy";
import { ReportDistributionService } from "@/lib/distribution-service";

export async function GET(
  request: Request,
  props: { params: Promise<{ id: string }> }
) {
  try {
    const sessionUser = await getSessionUser(request);
    if (!sessionUser) {
      return NextResponse.json({ error: "Unauthorized: Sesi login diperlukan." }, { status: 401 });
    }

    const params = await props.params;
    const report = await dbGetIncidentById(params.id);
    if (!report) {
      return NextResponse.json({ error: "Laporan tidak ditemukan." }, { status: 404 });
    }

    // Recipients of another branch's report are not visible (branch isolation).
    if (!await canAccessReportAsync(sessionUser, report)) {
      return NextResponse.json({ error: "Akses distribusi laporan ditolak." }, { status: 403 });
    }

    const records = await ReportDistributionService.getDistributionsForReport(params.id);
    return NextResponse.json({ data: records });
  } catch (error) {
    console.error("[GET /api/incidents/[id]/distributions]", error);
    return NextResponse.json({ error: "Failed to fetch distributions" }, { status: 500 });
  }
}
