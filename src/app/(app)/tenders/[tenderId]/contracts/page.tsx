import type { Metadata } from "next";
import Link from "next/link";
import { requirePermission } from "@/modules/auth/session";
import { hasPermission } from "@/modules/permissions/service";
import { listContracts } from "@/modules/contracts/service";
import { createContractAction } from "@/modules/contracts/actions";
import { formatDate, formatMoney } from "@/lib/format";
import { Card, EmptyState, StatusBadge, Td, Th } from "@/components/ui";
import { ContractForm } from "./contract-form";

export const metadata: Metadata = { title: "Hợp đồng" };
export const dynamic = "force-dynamic";

export default async function ContractsPage({
  params,
}: {
  params: Promise<{ tenderId: string }>;
}) {
  const ctx = await requirePermission("tender.read");
  const { tenderId } = await params;
  const contracts = await listContracts(ctx, tenderId);
  const canWrite = hasPermission(ctx, "tender.write");
  const createAction = createContractAction.bind(null, tenderId);

  return (
    <div className="space-y-6">
      <Card>
        {contracts.length === 0 ? (
          <EmptyState message="Chưa có hợp đồng nào cho gói thầu này" />
        ) : (
          <table className="w-full">
            <thead className="border-b border-slate-200 bg-slate-50">
              <tr>
                <Th>Số hợp đồng</Th>
                <Th>Ngày ký</Th>
                <Th className="text-right">Giá trị chưa VAT</Th>
                <Th className="text-right">Giá trị có VAT</Th>
                <Th className="text-right">Phụ lục</Th>
                <Th>Trạng thái</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {contracts.map((contract) => (
                <tr key={contract.id} className="hover:bg-slate-50">
                  <Td>
                    <Link
                      href={`/tenders/${tenderId}/contracts/${contract.id}`}
                      className="font-medium text-blue-600 hover:underline"
                    >
                      {contract.contractNumber}
                    </Link>
                    {contract.name ? (
                      <span className="block text-xs text-slate-500">
                        {contract.name}
                      </span>
                    ) : null}
                  </Td>
                  <Td>{formatDate(contract.signedDate)}</Td>
                  <Td className="text-right">
                    {formatMoney(contract.contractValueExcludingTax.toString())}
                  </Td>
                  <Td className="text-right font-medium">
                    {formatMoney(contract.contractValueIncludingTax.toString())}
                  </Td>
                  <Td className="text-right">{contract._count.amendments}</Td>
                  <Td>
                    <StatusBadge status={contract.status} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      {canWrite ? (
        <Card className="p-6">
          <h2 className="mb-4 text-sm font-semibold text-slate-900">
            Tạo hợp đồng mới
          </h2>
          <p className="mb-4 text-xs text-slate-500">
            Giá trị hợp đồng được chốt tự động từ danh mục hàng hóa hiện tại
            khi xác nhận. Sau khi xác nhận, danh mục chỉ thay đổi qua phụ lục.
          </p>
          <ContractForm action={createAction} submitLabel="Tạo hợp đồng (nháp)" />
        </Card>
      ) : null}
    </div>
  );
}
