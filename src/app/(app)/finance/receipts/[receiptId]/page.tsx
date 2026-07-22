import type { Metadata } from "next";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/modules/auth/session";
import { hasPermission } from "@/modules/permissions/service";
import { getReceiptById, unallocatedOf } from "@/modules/payments/receipt-service";
import { paidAmountOf } from "@/modules/invoicing/sales-service";
import {
  cancelReceiptAction,
  confirmReceiptAction,
  setReceiptAllocationsAction,
} from "@/modules/payments/actions";
import { d } from "@/lib/decimal";
import { formatDate, formatMoney } from "@/lib/format";
import { Card, PageHeader, StatusBadge, Td, Th } from "@/components/ui";
import {
  CancelForm,
  ConfirmButton,
} from "@/app/(app)/tenders/[tenderId]/contracts/[contractId]/contract-actions";
import { AllocationEditor } from "@/components/allocation-editor";

export const metadata: Metadata = { title: "Phiếu thu" };
export const dynamic = "force-dynamic";

export default async function ReceiptDetailPage({
  params,
}: {
  params: Promise<{ receiptId: string }>;
}) {
  const ctx = await requirePermission("payment.read");
  const { receiptId } = await params;
  const receipt = await getReceiptById(ctx, receiptId);
  const canWrite = hasPermission(ctx, "payment.write");
  const canConfirm = hasPermission(ctx, "payment.confirm");

  // Options: CONFIRMED invoices of this customer with outstanding > 0.
  let invoiceOptions: { id: string; label: string }[] = [];
  if (canWrite && receipt.status === "DRAFT") {
    const invoices = await prisma.salesInvoice.findMany({
      where: {
        organizationId: ctx.organizationId,
        customerId: receipt.customerId,
        status: "CONFIRMED",
      },
      include: {
        receiptAllocations: {
          include: { receipt: { select: { status: true } } },
        },
        advanceAllocations: {
          include: { advance: { select: { status: true } } },
        },
      },
      orderBy: { invoiceDate: "asc" },
    });
    invoiceOptions = invoices
      .map((invoice) => {
        const outstanding = d(invoice.totalIncludingTax).minus(
          paidAmountOf(invoice),
        );
        return {
          id: invoice.id,
          label: `${invoice.invoiceNumber} — còn ${formatMoney(outstanding.toString())}`,
          outstanding,
        };
      })
      .filter((option) => option.outstanding.greaterThan(0))
      .map(({ id, label }) => ({ id, label }));
  }

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader
        title={`Phiếu thu ${receipt.receiptNumber}`}
        subtitle={
          <span className="flex items-center gap-2">
            <StatusBadge status={receipt.status} />
            <span>
              KH: {receipt.customer.name} — {formatDate(receipt.receiptDate)} —{" "}
              <strong>{formatMoney(receipt.amount.toString())} đ</strong>
              {unallocatedOf(receipt).greaterThan(0)
                ? ` (chưa phân bổ ${formatMoney(unallocatedOf(receipt).toString())})`
                : ""}
            </span>
          </span>
        }
        actions={
          canConfirm && receipt.status === "DRAFT" ? (
            <ConfirmButton
              label="Xác nhận phiếu thu"
              action={confirmReceiptAction.bind(null, receipt.id)}
            />
          ) : undefined
        }
      />

      <Card className="p-6">
        <h2 className="mb-3 text-sm font-semibold text-slate-900">
          Phân bổ vào hóa đơn ({receipt.allocations.length})
        </h2>
        {receipt.allocations.length > 0 ? (
          <table className="mb-4 w-full">
            <thead className="border-b border-slate-200">
              <tr>
                <Th>Hóa đơn</Th>
                <Th>Gói thầu</Th>
                <Th className="text-right">Số tiền phân bổ</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {receipt.allocations.map((allocation) => (
                <tr key={allocation.id}>
                  <Td className="font-medium">
                    {allocation.salesInvoice.invoiceNumber}
                  </Td>
                  <Td>{allocation.salesInvoice.tender.code}</Td>
                  <Td className="text-right">
                    {formatMoney(allocation.amount.toString())}
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="mb-4 text-sm text-slate-400">
            Chưa phân bổ vào hóa đơn nào
          </p>
        )}

        {canWrite && receipt.status === "DRAFT" ? (
          <AllocationEditor
            action={setReceiptAllocationsAction.bind(null, receipt.id)}
            options={invoiceOptions}
            existing={receipt.allocations.map((allocation) => ({
              invoiceId: allocation.salesInvoiceId,
              amount: allocation.amount.toString(),
            }))}
            totalHint={formatMoney(receipt.amount.toString())}
          />
        ) : null}
      </Card>

      {canConfirm && receipt.status !== "CANCELLED" ? (
        <Card className="p-6">
          <h2 className="mb-2 text-sm font-semibold text-red-700">
            Hủy phiếu thu
          </h2>
          <p className="mb-3 text-xs text-slate-500">
            Hủy phiếu thu sẽ khôi phục số còn phải thu của các hóa đơn liên quan.
          </p>
          <CancelForm
            label="Hủy phiếu thu"
            action={cancelReceiptAction.bind(null, receipt.id)}
          />
        </Card>
      ) : null}
    </div>
  );
}
