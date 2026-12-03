import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { processReportLifecycles } from "@/lib/report-lifecycle-service";
import { isDummyEnvironment, isDummyEnvironmentRequested } from "@/lib/environment-policy";

export async function POST(request: Request) {
  if (isDummyEnvironment() || isDummyEnvironmentRequested()) {
    return NextResponse.json(
      {
        error: "Worker kedaluwarsa laporan dinonaktifkan pada Ekosistem Dummy.",
        code: "DUMMY_WORKER_DISABLED",
      },
      { status: 403 }
    );
  }
  try {
    const sessionUser = await getSessionUser(request);
    
    // Internal secret or admin authorization check
    const authHeader = request.headers.get("authorization");
    const internalSecret = process.env.SPARTA_INTERNAL_WORKER_SECRET;
    const isInternalAuth = Boolean(internalSecret && authHeader === `Bearer ${internalSecret}`);
    const isAdmin = sessionUser?.systemRole === "ADMIN";

    if (!isInternalAuth && !isAdmin) {
      // In dev or test environments, allow local invocation
      const isDevOrTest = process.env.NODE_ENV !== "production";
      if (!isDevOrTest) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
    }

    let body: Record<string, unknown> = {};
    try {
      body = await request.json();
    } catch {
      // Body may be empty
    }

    const { searchParams } = new URL(request.url);
    const simulatedNowParam = (body.simulatedNow as string) || searchParams.get("simulatedNow");
    const includeTestIds = Boolean(body.includeTestIds || searchParams.get("includeTestIds") === "true");

    // A future simulatedNow would expire every report still waiting for inspection, so production
    // always runs on the real clock (Zero Operational Bypass for System Admin).
    if (process.env.NODE_ENV === "production" && (simulatedNowParam || includeTestIds)) {
      return NextResponse.json(
        {
          error: "simulatedNow dan includeTestIds tidak diizinkan di production.",
          code: "SIMULATED_CLOCK_FORBIDDEN",
        },
        { status: 403 }
      );
    }

    const now = simulatedNowParam ? new Date(simulatedNowParam) : new Date();
    const result = await processReportLifecycles({
      now,
      includeTestIds,
    });

    return NextResponse.json({
      success: true,
      message: "Proses lifecycle dan kedaluwarsa laporan berhasil dijalankan.",
      data: result,
    });
  } catch (error) {
    console.error("[POST /api/incidents/expiration] Error:", error);
    return NextResponse.json(
      { error: "Gagal memproses kedaluwarsa laporan otomatis." },
      { status: 500 }
    );
  }
}

export async function GET(request: Request) {
  return POST(request);
}
