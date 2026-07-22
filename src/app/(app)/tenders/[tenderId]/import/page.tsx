import type { Metadata } from "next";
import { requirePermission } from "@/modules/auth/session";
import { hasPermission } from "@/modules/permissions/service";
import { listImportBatches } from "@/modules/tenders/import/service";
import { formatDateTime } from "@/lib/format";
import { Card, Td, Th } from "@/components/ui";
import { ImportWizard } from "./import-wizard";

export const metadata: Metadata = { title: "Nhập Excel" };
export const dynamic = "force-dynamic";

export default async function ImportPage({
  params,
}: {
  params: Promise<{ tenderId: string }>;
}) {
  const ctx = await requirePermission("tender.read");
  const { tenderId } = await params;
  const batches = await listImportBatches(ctx, tenderId);
  const canWrite = hasPermission(ctx, "tender.write");

  return (
    <div className="space-y-6">
      {canWrite ? (
        <ImportWizard tenderId={tenderId} />
      ) : (
        <Card className="p-6">
          <p className="text-sm text-slate-500">
            Bạn không có quyền nhập danh mục hàng hóa.
          </p>
        </Card>
      )}

      <Card className="p-6">
        <h2 className="mb-3 text-sm font-semibold text-slate-900">
          Lịch sử nhập ({batches.length})
        </h2>
        {batches.length === 0 ? (
          <p className="text-sm text-slate-400">Chưa có lần nhập nào</p>
        ) : (
          <table className="w-full">
            <thead className="border-b border-slate-200">
              <tr>
                <Th>Thời gian</Th>
                <Th>File</Th>
                <Th>Sheet</Th>
                <Th className="text-right">Tổng dòng</Th>
                <Th className="text-right">Đã nhập</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {batches.map((batch) => (
                <tr key={batch.id}>
                  <Td>{formatDateTime(batch.createdAt)}</Td>
                  <Td className="max-w-xs truncate">{batch.fileName}</Td>
                  <Td>{batch.sheetName ?? "—"}</Td>
                  <Td className="text-right">{batch.totalRows}</Td>
                  <Td className="text-right font-medium">{batch.importedRows}</Td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
