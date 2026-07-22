import type { Metadata } from "next";
import Link from "next/link";
import { requirePermission } from "@/modules/auth/session";
import { hasPermission } from "@/modules/permissions/service";
import { listAcceptances } from "@/modules/acceptances/service";
import { createAcceptanceAction } from "@/modules/acceptances/actions";
import { formatDate, formatQty } from "@/lib/format";
import { Card, EmptyState, StatusBadge, Td, Th } from "@/components/ui";
import { AcceptanceRecordForm } from "./acceptance-forms";

export const metadata: Metadata = { title: "Nghiệm thu" };
export const dynamic = "force-dynamic";

export default async function AcceptancesPage({
  params,
}: {
  params: Promise<{ tenderId: string }>;
}) {
  const ctx = await requirePermission("acceptance.read");
  const { tenderId } = await params;
  const records = await listAcceptances(ctx, tenderId);
  const canWrite = hasPermission(ctx, "acceptance.write");

  return (
    <div className="space-y-6">
      <Card className="p-6">
        <h2 className="mb-1 text-sm font-semibold text-slate-900">
          Biên bản nghiệm thu ({records.length})
        </h2>
        <p className="mb-4 text-xs text-slate-500">
          Nghiệm thu độc lập với giao hàng — hàng đã giao không tự động được
          tính là đã nghiệm thu.
        </p>
        {records.length > 0 ? (
          <table className="mb-4 w-full">
            <thead className="border-b border-slate-200">
              <tr>
                <Th>Số biên bản</Th>
                <Th>Ngày</Th>
                <Th className="text-right">Số dòng</Th>
                <Th className="text-right">Tổng SL</Th>
                <Th className="text-right">Điều chỉnh</Th>
                <Th>Trạng thái</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {records.map((record) => {
                const totalQty = record.items.reduce(
                  (acc, item) => acc + Number(item.quantity),
                  0,
                );
                return (
                  <tr key={record.id} className="hover:bg-slate-50">
                    <Td>
                      <Link
                        href={`/tenders/${tenderId}/acceptances/${record.id}`}
                        className="font-medium text-blue-600 hover:underline"
                      >
                        {record.acceptanceNumber}
                      </Link>
                      {record.description ? (
                        <span className="block text-xs text-slate-500">
                          {record.description}
                        </span>
                      ) : null}
                    </Td>
                    <Td>{formatDate(record.acceptanceDate)}</Td>
                    <Td className="text-right">{record.items.length}</Td>
                    <Td className="text-right">{formatQty(totalQty)}</Td>
                    <Td className="text-right">{record.adjustments.length}</Td>
                    <Td>
                      <StatusBadge status={record.status} />
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <EmptyState message="Chưa có biên bản nghiệm thu nào" />
        )}
        {canWrite ? (
          <div className="rounded-lg border border-dashed border-slate-300 p-4">
            <AcceptanceRecordForm
              action={createAcceptanceAction.bind(null, tenderId)}
            />
          </div>
        ) : null}
      </Card>
    </div>
  );
}
