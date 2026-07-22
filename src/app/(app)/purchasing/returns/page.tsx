import type { Metadata } from "next";
import Link from "next/link";
import { requirePermission } from "@/modules/auth/session";
import { hasPermission } from "@/modules/permissions/service";
import { listReturns } from "@/modules/inventory/return-service";
import { formatDate } from "@/lib/format";
import {
  Card,
  EmptyState,
  LinkButton,
  PageHeader,
  StatusBadge,
  Td,
  Th,
} from "@/components/ui";

export const metadata: Metadata = { title: "Trả hàng nhà cung cấp" };
export const dynamic = "force-dynamic";

export default async function ReturnsPage() {
  const ctx = await requirePermission("inventory.read");
  const returns = await listReturns(ctx);
  const canWrite = hasPermission(ctx, "inventory.write");

  return (
    <div className="max-w-4xl">
      <PageHeader
        title="Trả hàng nhà cung cấp"
        subtitle={`${returns.length} phiếu trả`}
        actions={
          canWrite ? (
            <LinkButton href="/purchasing/returns/new">+ Tạo phiếu trả</LinkButton>
          ) : undefined
        }
      />

      <Card>
        {returns.length === 0 ? (
          <EmptyState message="Chưa có phiếu trả hàng nào" />
        ) : (
          <table className="w-full">
            <thead className="border-b border-slate-200 bg-slate-50">
              <tr>
                <Th>Số phiếu</Th>
                <Th>Nhà cung cấp</Th>
                <Th>Ngày trả</Th>
                <Th className="text-right">Số dòng</Th>
                <Th>Trạng thái</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {returns.map((supplierReturn) => (
                <tr key={supplierReturn.id} className="hover:bg-slate-50">
                  <Td>
                    <Link
                      href={`/purchasing/returns/${supplierReturn.id}`}
                      className="font-medium text-blue-600 hover:underline"
                    >
                      {supplierReturn.returnNumber}
                    </Link>
                  </Td>
                  <Td>{supplierReturn.supplier.name}</Td>
                  <Td>{formatDate(supplierReturn.returnDate)}</Td>
                  <Td className="text-right">{supplierReturn.items.length}</Td>
                  <Td>
                    <StatusBadge status={supplierReturn.status} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
