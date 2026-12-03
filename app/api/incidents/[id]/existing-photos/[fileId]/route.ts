import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { canAccessReportAsync } from "@/lib/report-access-policy";
import { dbGetIncidentById } from "@/lib/incident-db";
import { existingPhotoStoreCode } from "@/lib/store-existing-photos/naming";
import { getExistingPhoto } from "@/lib/store-existing-photos/repository";
import { loadExistingPhoto } from "@/lib/store-existing-photos/photo-loader";

type RouteContext = { params: Promise<{ id: string; fileId: string }> };

export async function GET(request: Request, { params }: RouteContext) {
  try {
    const sessionUser = await getSessionUser(request);
    if (!sessionUser) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id, fileId } = await params;
    if (!/^[A-Za-z0-9_-]{10,128}$/.test(fileId)) {
      return NextResponse.json({ error: "Parameter tidak valid." }, { status: 400 });
    }

    const incident = await dbGetIncidentById(id);
    if (!incident) return NextResponse.json({ error: "Laporan kejadian tidak ditemukan." }, { status: 404 });
    if (!await canAccessReportAsync(sessionUser, incident)) {
      return NextResponse.json({ error: "Akses foto laporan ditolak." }, { status: 403 });
    }

    // Only photos indexed for this report's own store can be opened through this report.
    const storeCode = existingPhotoStoreCode(incident);
    const row = storeCode ? await getExistingPhoto(storeCode, fileId) : null;
    if (!row) return NextResponse.json({ error: "Foto bukan foto existing toko laporan ini." }, { status: 404 });

    const buffer = await loadExistingPhoto(row);
    if (!buffer) return NextResponse.json({ error: "Foto existing tidak dapat dimuat dari Google Drive." }, { status: 502 });

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "image/jpeg",
        "Content-Length": buffer.length.toString(),
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    console.error("[GET /api/incidents/:id/existing-photos/:fileId]", err);
    return NextResponse.json({ error: "Gagal memuat foto existing toko." }, { status: 500 });
  }
}
