import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { canAccessReportAsync } from "@/lib/report-access-policy";
import { dbGetIncidentById } from "@/lib/incident-db";
import { withAppBasePath } from "@/lib/app-base-path";
import { existingPhotoLabel, existingPhotoStoreCode } from "@/lib/store-existing-photos/naming";
import { listExistingPhotos } from "@/lib/store-existing-photos/repository";

type RouteContext = { params: Promise<{ id: string }> };

/** Existing photos of the report's store (STORE PHOTOS archive). Files are served by the [fileId] route. */
export async function GET(request: Request, { params }: RouteContext) {
  try {
    const sessionUser = await getSessionUser(request);
    if (!sessionUser) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await params;
    const incident = await dbGetIncidentById(id);
    if (!incident) return NextResponse.json({ error: "Laporan kejadian tidak ditemukan." }, { status: 404 });
    if (!await canAccessReportAsync(sessionUser, incident)) {
      return NextResponse.json({ error: "Akses foto laporan ditolak." }, { status: 403 });
    }

    const storeCode = existingPhotoStoreCode(incident);
    if (!storeCode) return NextResponse.json({ applicable: false, storeCode: null, photos: [] });

    const rows = await listExistingPhotos(storeCode);
    const base = `/api/incidents/${encodeURIComponent(id)}/existing-photos/`;
    return NextResponse.json(
      {
        applicable: true,
        storeCode,
        photos: rows.map((row, idx) => ({
          id: row.driveFileId,
          label: existingPhotoLabel(row, idx),
          caption: row.caption,
          url: withAppBasePath(base + encodeURIComponent(row.driveFileId)),
        })),
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    console.error("[GET /api/incidents/:id/existing-photos]", err);
    return NextResponse.json({ error: "Gagal memuat foto existing toko." }, { status: 500 });
  }
}
