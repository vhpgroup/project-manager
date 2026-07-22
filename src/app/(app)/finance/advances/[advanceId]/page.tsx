import type { Metadata } from "next";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/modules/auth/session";
import { hasPermission } from "@/modules/permissions/service";
import {
  appliedAmountOf,
  getAdvanceById,
} from "@/modules/payments/advance-service";
import { paidAmountOf } from "@/modules/invoicing/sales-service";
import { paidAmountOfSupplierInvoice } from "@/modules/invoicing/supplier-service";
import {
  applyAdvanceAction,
  cancelAdvanceAction,
  confirmAdvanceAction,
  removeAdvanceApplicationAction,
} from "@/modules/payments/actions";
import { d } from "@/lib/decimal";
import { formatDate, formatMoney } from "@/lib/format";
import { Card, PageHeader, StatusBadge, Td, Th } from "@/components/ui";
import {
  CancelForm,
  ConfirmButton,
} from "@/app/(app)/tenders/[tenderId]/contracts/[contractId]/contract-actions";
import { ApplyAdvanceForm } from "../advance-form";

export const metadata: Metadata = { title: "Tạm ứng" };
export const dynamic = "force-dynamic";

export default async function AdvanceDetailPage({
  params,
}: {
  params: Promise<{ advanceId: string }>;
}) {
  const ctx = await requirePermission("payment.read");
  const { advanceId } = await params;
  const advance = await getAdvanceById(ctx, advanceId);
  const canWrite = hasPermission(ctx, "payment.write");
  const canConfirm = hasPermission(ctx, "payment.confirm");

  const unapplied = d(advance.amount).minus(appliedAmountOf(advance));
  const isCustomerAdvance = advance.direction === "CUSTOMER_ADVANCE";

  // Invoice options for applying (outstanding > 0, matching partner).
  let invoiceOptions: { id: string; label: string }[] = [];
  if (canWrite && advance.status === "CONFIRMED" && unapplied.greaterThan(0)) {
    if (isCustomerAdvance && advance.customerId) {
      const invoices = await prisma.salesInvoice.findMany({
        where: {
          organizationId: ctx.organizationId,
          customerId: advance.customerId,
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
      });
      invoiceOptions = invoices
        .map((invoice) => ({
          id: invoice.id,
          outstanding: d(invoice.totalIncludingTax).minus(paidAmountOf(invoice)),
          number: invoice.invoiceNumber,
        }))
        .filter((option) => option.outstanding.greaterThan(0))
        .map((option) => ({
          id: option.id,
          label: `${option.number} — còn ${formatMoney(option.outstanding.toString())}`,
        }));
    } else if (!isCustomerAdvance && advance.supplierId) {
      const invoices = await prisma.supplierInvoice.findMany({
        where: {
          organizationId: ctx.organizationId,
          supplierId: advance.supplierId,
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
      });
      invoiceOptions = invoices
        .map((invoice) => ({
          id: invoice.id,
          outstanding: d(invoice.totalIncludingTax).minus(
            paidAmountOfSupplierInvoice(invoice),
          ),
          number: invoice.invoiceNumber,
        }))
        .filter((option) => option.outstanding.greaterThan(0))
        .map((option) => ({
          id: option.id,
          label: `${option.number} — còn ${formatMoney(option.outstanding.toString())}`,
        }));
    }
  }

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader
        title={`Tạm ứng ${advance.advanceNumber}`}
        subtitle={
          <span className="flex items-center gap-2">
            <StatusBadge status={advance.status} />
            <span>
              {isCustomerAdvance ? "KH ứng trước" : "Ứng cho NCC"}:{" "}
              {advance.customer?.name ?? advance.supplier?.name} —{" "}
              {formatDate(advance.advanceDate)} —{" "}
              <strong>{formatMoney(advance.amount.toString())} đ</strong> (chưa
              áp {formatMoney(unapplied.toString())})
            </span>
          </span>
        }
        actions={
          canConfirm && advance.status === "DRAFT" ? (
            <ConfirmButton
              label="Xác nhận tạm ứng"
              action={confirmAdvanceAction.bind(null, advance.id)}
            />
          ) : undefined
        }
      />

      <Card className="p-6">
        <h2 className="mb-3 text-sm font-semibold text-slate-900">
          Đã áp vào hóa đơn ({advance.allocations.length})
        </h2>
        {advance.allocations.length > 0 ? (
          <table className="mb-4 w-full">
            <thead className="border-b border-slate-200">
              <tr>
                <Th>Hóa đơn</Th>
                <Th className="text-right">Số tiền</Th>
                {canWrite ? <Th /> : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {advance.allocations.map((allocation) => (
                <tr key={allocation.id}>
                  <Td className="font-medium">
                    {allocation.salesInvoice?.invoiceNumber ??
                      allocation.supplierInvoice?.invoiceNumber}
                  </Td>
                  <Td className="text-right">
                    {formatMoney(allocation.amount.toString())}
                  </Td>
                  {canWrite ? (
                    <Td>
                      <form
                        action={async () => {
                          "use server";
                          await removeAdvanceApplicationAction(
                            advance.id,
                            allocation.id,
                          );
                        }}
                      >
                        <button className="text-xs text-red-500 hover:underline">
                          Gỡ
                        </button>
                      </form>
                    </Td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="mb-4 text-sm text-slate-400">
            Chưa áp vào hóa đơn nào — tạm ứng không bắt buộc gắn với hóa đơn.
          </p>
        )}

        {canWrite &&
        advance.status === "CONFIRMED" &&
        unapplied.greaterThan(0) &&
        invoiceOptions.length > 0 ? (
          <ApplyAdvanceForm
            action={applyAdvanceAction.bind(null, advance.id)}
            invoiceOptions={invoiceOptions}
            invoiceFieldName={
              isCustomerAdvance ? "salesInvoiceId" : "supplierInvoiceId"
            }
            unappliedHint={formatMoney(unapplied.toString())}
          />
        ) : null}
      </Card>

      {canConfirm && advance.status !== "CANCELLED" ? (
        <Card className="p-6">
          <h2 className="mb-2 text-sm font-semibold text-red-700">Hủy tạm ứng</h2>
          <p className="mb-3 text-xs text-slate-500">
            Phải gỡ hết các phân bổ trước khi hủy.
          </p>
          <CancelForm
            label="Hủy tạm ứng"
            action={cancelAdvanceAction.bind(null, advance.id)}
          />
        </Card>
      ) : null}
    </div>
  );
}
