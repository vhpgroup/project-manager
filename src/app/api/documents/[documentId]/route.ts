import { NextResponse } from "next/server";
import { getAuthContext } from "@/modules/auth/session";
import { downloadDocument } from "@/modules/documents/service";
import { isAppError } from "@/lib/errors";

export const dynamic = "force-dynamic";

/**
 * GET /api/documents/[documentId] — authorized document download.
 * No permanent public URL exists: every request re-checks the session,
 * organization scope and document.read; each download is audit-logged with
 * the downloader and timestamp.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ documentId: string }> },
) {
  const ctx = await getAuthContext();
  if (!ctx) {
    return NextResponse.json({ error: "Yêu cầu đăng nhập" }, { status: 401 });
  }
  try {
    const { documentId } = await params;
    const { document, content } = await downloadDocument(ctx, documentId);
    return new NextResponse(new Uint8Array(content), {
      headers: {
        "Content-Type": document.mimeType,
        "Content-Length": String(document.sizeBytes),
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(document.fileName)}`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    if (isAppError(error)) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("document download failed", error);
    return NextResponse.json({ error: "Lỗi hệ thống" }, { status: 500 });
  }
}
