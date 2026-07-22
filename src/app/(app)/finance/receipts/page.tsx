import type { Metadata } from "next";
import Link from "next/link";
import { requirePermission } from "@/modules/auth/session";
import { hasPermission } from "@/modules/permissions/service";
import { listReceipts, unallocatedOf } from "@/modules/payments/receipt-service";
import { listCustomers } from "@/modules/customers/service";
import { createReceiptAction } from "@/modules/payments/actions";
import { formatDate, formatMoney } from "@/lib/format";
import { Card, EmptyState, PageHeader, StatusBadge, Td, Th } from "@/components/ui";
import { MoneyDocForm } from "../money-doc-form";

export const metadata: Metadata = { title: "Phiếu thu" };
export const dynamic = "force-dynamic";

export default async function ReceiptsPage() {
  const ctx = await requirePermission("payment.read");
  const canWrite = hasPermission(ctx, "payment.write");

  const [receipts, customers] = await Promise.all([
    listReceipts(ctx),
    canWrite ? listCustomers(ctx, { pageSize: 200 }) : Promise.resolve(null),
  ]);

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader title="Phiếu thu" subtitle={`${receipts.length} phiếu`} />

      <Card>
        {receipts.length === 0 ? (
          <EmptyState message="Chưa có phiếu thu nào" />
        ) : (
          <table className="w-full">
            <thead className="border-b border-slate-200 bg-slate-50">
              <tr>
                <Th>Số phiếu</Th>
                <Th>Khách hàng</Th>
                <Th>Ngày</Th>
                <Th className="text-right">Số tiền</Th>
                <Th className="text-right">Chưa phân bổ</Th>
                <Th>Trạng thái</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {receipts.map((receipt) => (
                <tr key={receipt.id} className="hover:bg-slate-50">
                  <Td>
                    <Link
                      href={`/finance/receipts/${receipt.id}`}
                      className="font-medium text-blue-600 hover:underline"
                    >
                      {receipt.receiptNumber}
                    </Link>
                  </Td>
                  <Td>{receipt.customer.name}</Td>
                  <Td>{formatDate(receipt.receiptDate)}</Td>
                  <Td className="text-right">
                    {formatMoney(receipt.amount.toString())}
                  </Td>
                  <Td className="text-right text-amber-700">
                    {formatMoney(unallocatedOf(receipt).toString())}
                  </Td>
                  <Td>
                    <StatusBadge status={receipt.status} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      {canWrite && customers ? (
        <Card className="p-6">
          <h2 className="mb-3 text-sm font-semibold text-slate-900">
            Tạo phiếu thu
          </h2>
          <MoneyDocForm
            action={createReceiptAction}
            partnerLabel="Khách hàng"
            partnerFieldName="customerId"
            partners={customers.customers.map((customer) => ({
              id: customer.id,
              label: `${customer.code} — ${customer.name}`,
            }))}
            numberLabel="Số phiếu (tự sinh nếu trống)"
            numberFieldName="receiptNumber"
            dateLabel="Ngày thu"
            dateFieldName="receiptDate"
            amountLabel="Số tiền thu"
            submitLabel="Tạo phiếu thu (nháp)"
          />
        </Card>
      ) : null}
    </div>
  );
}
