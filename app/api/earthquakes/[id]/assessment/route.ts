import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { dbGetEarthquakeEventById } from "@/lib/earthquake-db";
import { summarizeEarthquakeAssessment } from "@/lib/earthquake-dashboard-status";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * Read-only V1 + MMI outcome for one earthquake: workflow status, decision deadline and
 * qualifying-store counts per branch. Store names and coordinates are not returned.
 */
export async function GET(request: Request, { params }: RouteContext) {
  const sessionUser = await getSessionUser(request);
  if (!sessionUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const event = await dbGetEarthquakeEventById(id);
  return NextResponse.json(
    { data: summarizeEarthquakeAssessment(event?.raw_metadata) },
    { headers: { "Cache-Control": "no-store" } }
  );
}
