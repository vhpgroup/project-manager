import { NextResponse } from "next/server";
import { getAuthContext } from "@/modules/auth/session";
import { exportReconciliation } from "@/modules/reporting/export";
import { isAppError } from "@/lib/errors";

export const dynamic = "force-dynamic";

/**
 * GET /api/exports/tenders/[tenderId] — xlsx export of the reconciliation
 * table. Money/cost columns follow the caller's permissions.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ tenderId: string }> },
) {
  const ctx = await getAuthContext();
  if (!ctx) {
    return NextResponse.json({ error: "Yêu cầu đăng nhập" }, { status: 401 });
  }
  try {
    const { tenderId } = await params;
    const { buffer, tenderCode } = await exportReconciliation(ctx, tenderId);
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="doi-soat-${encodeURIComponent(tenderCode)}.xlsx"`,
      },
    });
  } catch (error) {
    if (isAppError(error)) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("export reconciliation failed", error);
    return NextResponse.json({ error: "Lỗi hệ thống" }, { status: 500 });
  }
}
