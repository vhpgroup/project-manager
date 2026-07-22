import type { Metadata } from "next";
import { requirePermission } from "@/modules/auth/session";
import { listAuditLogs } from "@/modules/audit/query";

export const metadata: Metadata = { title: "Nhật ký hệ thống" };
export const dynamic = "force-dynamic";

function formatTime(date: Date): string {
  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "short",
    timeStyle: "medium",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(date);
}

function JsonCell({ value }: { value: unknown }) {
  if (value === null || value === undefined) {
    return <span className="text-slate-300">—</span>;
  }
  return (
    <pre className="max-w-xs overflow-x-auto whitespace-pre-wrap break-all text-[11px] text-slate-600">
      {JSON.stringify(value)}
    </pre>
  );
}

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const ctx = await requirePermission("audit.read");
  const params = await searchParams;
  const page = Number(params.page ?? "1") || 1;
  const result = await listAuditLogs(ctx, { page });
  const totalPages = Math.max(1, Math.ceil(result.total / result.pageSize));

  return (
    <div>
      <h1 className="text-xl font-bold text-slate-900">Nhật ký hệ thống</h1>
      <p className="mt-1 text-sm text-slate-500">
        {result.total} bản ghi — trang {result.page}/{totalPages}
      </p>

      <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Thời gian</th>
              <th className="px-4 py-3">Người thực hiện</th>
              <th className="px-4 py-3">Hành động</th>
              <th className="px-4 py-3">Đối tượng</th>
              <th className="px-4 py-3">Trước</th>
              <th className="px-4 py-3">Sau</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {result.rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                  Chưa có bản ghi nào
                </td>
              </tr>
            ) : (
              result.rows.map((row) => (
                <tr key={row.id} className="align-top">
                  <td className="whitespace-nowrap px-4 py-2 text-xs text-slate-600">
                    {formatTime(row.createdAt)}
                  </td>
                  <td className="px-4 py-2">
                    <p className="text-xs font-medium text-slate-800">
                      {row.userFullName ?? "Hệ thống / ẩn danh"}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {row.userEmail ?? ""}
                    </p>
                  </td>
                  <td className="px-4 py-2">
                    <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">
                      {row.action}
                    </code>
                  </td>
                  <td className="px-4 py-2 text-xs text-slate-600">
                    {row.entityType}
                    <span className="block break-all text-[11px] text-slate-400">
                      {row.entityId}
                    </span>
                  </td>
                  <td className="px-4 py-2">
                    <JsonCell value={row.before} />
                  </td>
                  <td className="px-4 py-2">
                    <JsonCell value={row.after} />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="mt-4 flex gap-2">
        {result.page > 1 ? (
          <a
            href={`/audit?page=${result.page - 1}`}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            ← Trang trước
          </a>
        ) : null}
        {result.page < totalPages ? (
          <a
            href={`/audit?page=${result.page + 1}`}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Trang sau →
          </a>
        ) : null}
      </div>
    </div>
  );
}
