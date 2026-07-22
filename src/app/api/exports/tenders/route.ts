import { NextResponse } from "next/server";
import { getAuthContext } from "@/modules/auth/session";
import { exportTenderList } from "@/modules/reporting/export";
import { isAppError } from "@/lib/errors";

export const dynamic = "force-dynamic";

/**
 * GET /api/exports/tenders — xlsx export of the tender list.
 * Columns follow the caller's permissions (finance columns only with
 * finance.read) — same policy as the UI.
 */
export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) {
    return NextResponse.json({ error: "Yêu cầu đăng nhập" }, { status: 401 });
  }
  try {
    const buffer = await exportTenderList(ctx);
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="danh-sach-goi-thau.xlsx"',
      },
    });
  } catch (error) {
    if (isAppError(error)) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("export tenders failed", error);
    return NextResponse.json({ error: "Lỗi hệ thống" }, { status: 500 });
  }
}
