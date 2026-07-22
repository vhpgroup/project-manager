import type { Metadata } from "next";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/modules/auth/session";
import { hasPermission } from "@/modules/permissions/service";
import { getSupplierPaymentById } from "@/modules/payments/payment-service";
import { paidAmountOfSupplierInvoice } from "@/modules/invoicing/supplier-service";
import {
  cancelSupplierPaymentAction,
  confirmSupplierPaymentAction,
  setPaymentAllocationsAction,
} from "@/modules/payments/actions";
import { d } from "@/lib/decimal";
import { formatDate, formatMoney } from "@/lib/format";
import { Card, PageHeader, StatusBadge, Td, Th } from "@/components/ui";
import {
  CancelForm,
  ConfirmButton,
} from "@/app/(app)/tenders/[tenderId]/contracts/[contractId]/contract-actions";
import { AllocationEditor } from "@/components/allocation-editor";

export const metadata: Metadata = { title: "Phiếu chi" };
export const dynamic = "force-dynamic";

export default async function PaymentDetailPage({
  params,
}: {
  params: Promise<{ paymentId: string }>;
}) {
  const ctx = await requirePermission("payment.read");
  const { paymentId } = await params;
  const payment = await getSupplierPaymentById(ctx, paymentId);
  const canWrite = hasPermission(ctx, "payment.write");
  const canConfirm = hasPermission(ctx, "payment.confirm");

  let invoiceOptions: { id: string; label: string }[] = [];
  if (canWrite && payment.status === "DRAFT") {
    const invoices = await prisma.supplierInvoice.findMany({
      where: {
        organizationId: ctx.organizationId,
        supplierId: payment.supplierId,
        status: "CONFIRMED",
      },
      include: {
        paymentAllocations: {
          include: { supplierPayment: { select: { status: true } } },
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
          paidAmountOfSupplierInvoice(invoice),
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
        title={`Phiếu chi ${payment.paymentNumber}`}
        subtitle={
          <span className="flex items-center gap-2">
            <StatusBadge status={payment.status} />
            <span>
              NCC: {payment.supplier.name} — {formatDate(payment.paymentDate)} —{" "}
              <strong>{formatMoney(payment.amount.toString())} đ</strong>
            </span>
          </span>
        }
        actions={
          canConfirm && payment.status === "DRAFT" ? (
            <ConfirmButton
              label="Xác nhận phiếu chi"
              action={confirmSupplierPaymentAction.bind(null, payment.id)}
            />
          ) : undefined
        }
      />

      <Card className="p-6">
        <h2 className="mb-3 text-sm font-semibold text-slate-900">
          Phân bổ vào hóa đơn NCC ({payment.allocations.length})
        </h2>
        {payment.allocations.length > 0 ? (
          <table className="mb-4 w-full">
            <thead className="border-b border-slate-200">
              <tr>
                <Th>Hóa đơn</Th>
                <Th>Ngày HĐ</Th>
                <Th className="text-right">Số tiền phân bổ</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {payment.allocations.map((allocation) => (
                <tr key={allocation.id}>
                  <Td className="font-medium">
                    {allocation.supplierInvoice.invoiceNumber}
                  </Td>
                  <Td>{formatDate(allocation.supplierInvoice.invoiceDate)}</Td>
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

        {canWrite && payment.status === "DRAFT" ? (
          <AllocationEditor
            action={setPaymentAllocationsAction.bind(null, payment.id)}
            options={invoiceOptions}
            existing={payment.allocations.map((allocation) => ({
              invoiceId: allocation.supplierInvoiceId,
              amount: allocation.amount.toString(),
            }))}
            totalHint={formatMoney(payment.amount.toString())}
          />
        ) : null}
      </Card>

      {canConfirm && payment.status !== "CANCELLED" ? (
        <Card className="p-6">
          <h2 className="mb-2 text-sm font-semibold text-red-700">
            Hủy phiếu chi
          </h2>
          <CancelForm
            label="Hủy phiếu chi"
            action={cancelSupplierPaymentAction.bind(null, payment.id)}
          />
        </Card>
      ) : null}
    </div>
  );
}
