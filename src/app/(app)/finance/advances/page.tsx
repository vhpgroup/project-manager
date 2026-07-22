import type { Metadata } from "next";
import Link from "next/link";
import { requirePermission } from "@/modules/auth/session";
import { hasPermission } from "@/modules/permissions/service";
import { appliedAmountOf, listAdvances } from "@/modules/payments/advance-service";
import { listCustomers } from "@/modules/customers/service";
import { listSuppliers } from "@/modules/suppliers/service";
import { prisma } from "@/lib/db";
import { createAdvanceAction } from "@/modules/payments/actions";
import { d } from "@/lib/decimal";
import { formatDate, formatMoney } from "@/lib/format";
import { Card, EmptyState, PageHeader, StatusBadge, Td, Th } from "@/components/ui";
import { AdvanceForm } from "./advance-form";

export const metadata: Metadata = { title: "Tạm ứng" };
export const dynamic = "force-dynamic";

export default async function AdvancesPage() {
  const ctx = await requirePermission("payment.read");
  const canWrite = hasPermission(ctx, "payment.write");

  const [advances, customers, suppliers, tenders] = await Promise.all([
    listAdvances(ctx),
    canWrite ? listCustomers(ctx, { pageSize: 200 }) : Promise.resolve(null),
    canWrite ? listSuppliers(ctx, { pageSize: 200 }) : Promise.resolve(null),
    canWrite
      ? prisma.tender.findMany({
          where: { organizationId: ctx.organizationId, status: "ACTIVE" },
          select: { id: true, code: true, name: true },
          orderBy: { createdAt: "desc" },
          take: 200,
        })
      : Promise.resolve([]),
  ]);

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader
        title="Tạm ứng"
        subtitle="Tạm ứng không bắt buộc gắn với hóa đơn — áp vào hóa đơn sau khi phát hành"
      />

      <Card>
        {advances.length === 0 ? (
          <EmptyState message="Chưa có khoản tạm ứng nào" />
        ) : (
          <table className="w-full">
            <thead className="border-b border-slate-200 bg-slate-50">
              <tr>
                <Th>Số</Th>
                <Th>Loại</Th>
                <Th>Đối tác</Th>
                <Th>Ngày</Th>
                <Th className="text-right">Số tiền</Th>
                <Th className="text-right">Chưa áp dụng</Th>
                <Th>Trạng thái</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {advances.map((advance) => {
                const unapplied = d(advance.amount).minus(
                  appliedAmountOf(advance),
                );
                return (
                  <tr key={advance.id} className="hover:bg-slate-50">
                    <Td>
                      <Link
                        href={`/finance/advances/${advance.id}`}
                        className="font-medium text-blue-600 hover:underline"
                      >
                        {advance.advanceNumber}
                      </Link>
                    </Td>
                    <Td>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                          advance.direction === "CUSTOMER_ADVANCE"
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-blue-50 text-blue-700"
                        }`}
                      >
                        {advance.direction === "CUSTOMER_ADVANCE"
                          ? "KH ứng trước"
                          : "Ứng cho NCC"}
                      </span>
                    </Td>
                    <Td>
                      {advance.customer?.name ?? advance.supplier?.name ?? "—"}
                      {advance.tender ? (
                        <span className="block text-[11px] text-slate-400">
                          Gói {advance.tender.code}
                        </span>
                      ) : null}
                    </Td>
                    <Td>{formatDate(advance.advanceDate)}</Td>
                    <Td className="text-right">
                      {formatMoney(advance.amount.toString())}
                    </Td>
                    <Td className="text-right text-amber-700">
                      {formatMoney(unapplied.toString())}
                    </Td>
                    <Td>
                      <StatusBadge status={advance.status} />
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>

      {canWrite && customers && suppliers ? (
        <Card className="p-6">
          <h2 className="mb-3 text-sm font-semibold text-slate-900">
            Ghi nhận tạm ứng
          </h2>
          <AdvanceForm
            action={createAdvanceAction}
            customers={customers.customers.map((customer) => ({
              id: customer.id,
              label: `${customer.code} — ${customer.name}`,
            }))}
            suppliers={suppliers.suppliers.map((supplier) => ({
              id: supplier.id,
              label: `${supplier.code} — ${supplier.name}`,
            }))}
            tenders={tenders.map((tender) => ({
              id: tender.id,
              label: `${tender.code} — ${tender.name}`,
            }))}
          />
        </Card>
      ) : null}
    </div>
  );
}
