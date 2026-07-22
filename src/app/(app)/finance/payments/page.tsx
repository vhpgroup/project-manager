import type { Metadata } from "next";
import Link from "next/link";
import { requirePermission } from "@/modules/auth/session";
import { hasPermission } from "@/modules/permissions/service";
import { listSupplierPayments } from "@/modules/payments/payment-service";
import { listSuppliers } from "@/modules/suppliers/service";
import { createSupplierPaymentAction } from "@/modules/payments/actions";
import { formatDate, formatMoney } from "@/lib/format";
import { Card, EmptyState, PageHeader, StatusBadge, Td, Th } from "@/components/ui";
import { MoneyDocForm } from "../money-doc-form";

export const metadata: Metadata = { title: "Phiếu chi" };
export const dynamic = "force-dynamic";

export default async function PaymentsPage() {
  const ctx = await requirePermission("payment.read");
  const canWrite = hasPermission(ctx, "payment.write");

  const [payments, suppliers] = await Promise.all([
    listSupplierPayments(ctx),
    canWrite ? listSuppliers(ctx, { pageSize: 200 }) : Promise.resolve(null),
  ]);

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader title="Phiếu chi" subtitle={`${payments.length} phiếu`} />

      <Card>
        {payments.length === 0 ? (
          <EmptyState message="Chưa có phiếu chi nào" />
        ) : (
          <table className="w-full">
            <thead className="border-b border-slate-200 bg-slate-50">
              <tr>
                <Th>Số phiếu</Th>
                <Th>Nhà cung cấp</Th>
                <Th>Ngày</Th>
                <Th className="text-right">Số tiền</Th>
                <Th>Trạng thái</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {payments.map((payment) => (
                <tr key={payment.id} className="hover:bg-slate-50">
                  <Td>
                    <Link
                      href={`/finance/payments/${payment.id}`}
                      className="font-medium text-blue-600 hover:underline"
                    >
                      {payment.paymentNumber}
                    </Link>
                  </Td>
                  <Td>{payment.supplier.name}</Td>
                  <Td>{formatDate(payment.paymentDate)}</Td>
                  <Td className="text-right">
                    {formatMoney(payment.amount.toString())}
                  </Td>
                  <Td>
                    <StatusBadge status={payment.status} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      {canWrite && suppliers ? (
        <Card className="p-6">
          <h2 className="mb-3 text-sm font-semibold text-slate-900">
            Tạo phiếu chi
          </h2>
          <MoneyDocForm
            action={createSupplierPaymentAction}
            partnerLabel="Nhà cung cấp"
            partnerFieldName="supplierId"
            partners={suppliers.suppliers.map((supplier) => ({
              id: supplier.id,
              label: `${supplier.code} — ${supplier.name}`,
            }))}
            numberLabel="Số phiếu (tự sinh nếu trống)"
            numberFieldName="paymentNumber"
            dateLabel="Ngày chi"
            dateFieldName="paymentDate"
            amountLabel="Số tiền chi"
            submitLabel="Tạo phiếu chi (nháp)"
          />
        </Card>
      ) : null}
    </div>
  );
}
