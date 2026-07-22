import type { Metadata } from "next";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/modules/auth/session";
import { hasPermission } from "@/modules/permissions/service";
import {
  getSupplierInvoiceById,
  paidAmountOfSupplierInvoice,
} from "@/modules/invoicing/supplier-service";
import {
  addSupplierInvoiceItemAction,
  cancelSupplierInvoiceAction,
  confirmSupplierInvoiceAction,
  deleteSupplierInvoiceItemAction,
} from "@/modules/invoicing/actions";
import { d, roundMoney } from "@/lib/decimal";
import { formatDate, formatMoney, formatQty } from "@/lib/format";
import { Card, PageHeader, StatusBadge, Td, Th } from "@/components/ui";
import {
  CancelForm,
  ConfirmButton,
} from "@/app/(app)/tenders/[tenderId]/contracts/[contractId]/contract-actions";
import { InvoiceItemForm } from "@/app/(app)/invoices/[invoiceId]/invoice-item-form";

export const metadata: Metadata = { title: "Hóa đơn nhà cung cấp" };
export const dynamic = "force-dynamic";

export default async function SupplierInvoiceDetailPage({
  params,
}: {
  params: Promise<{ invoiceId: string }>;
}) {
  const ctx = await requirePermission("invoice.read");
  const { invoiceId } = await params;
  const invoice = await getSupplierInvoiceById(ctx, invoiceId);
  const canWrite = hasPermission(ctx, "invoice.write");
  const canConfirm = hasPermission(ctx, "invoice.confirm");

  // Tender item options across active tenders (for actual-cost linkage).
  const itemOptions =
    canWrite && invoice.status === "DRAFT"
      ? (
          await prisma.tenderItem.findMany({
            where: {
              organizationId: ctx.organizationId,
              tender: { status: "ACTIVE" },
            },
            select: {
              id: true,
              itemCode: true,
              itemName: true,
              tender: { select: { code: true } },
            },
            take: 500,
          })
        ).map((item) => ({
          id: item.id,
          label: `[${item.tender.code}] ${item.itemCode} — ${item.itemName}`,
        }))
      : [];

  const paid = paidAmountOfSupplierInvoice(invoice);
  const outstanding = d(invoice.totalIncludingTax).minus(paid);

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader
        title={`HĐ NCC ${invoice.invoiceNumber}`}
        subtitle={
          <span className="flex items-center gap-2">
            <StatusBadge status={invoice.status} />
            <span>
              NCC: {invoice.supplier.name} — Ngày:{" "}
              {formatDate(invoice.invoiceDate)}
              {invoice.dueDate ? ` — Hạn: ${formatDate(invoice.dueDate)}` : ""}
            </span>
          </span>
        }
        actions={
          canConfirm && invoice.status === "DRAFT" ? (
            <ConfirmButton
              label="Xác nhận hóa đơn"
              action={confirmSupplierInvoiceAction.bind(null, invoice.id)}
            />
          ) : undefined
        }
      />

      {invoice.status === "CONFIRMED" ? (
        <div className="grid grid-cols-3 gap-4">
          <Card className="p-4">
            <p className="text-xs text-slate-500">Tổng có VAT</p>
            <p className="mt-1 text-xl font-bold">
              {formatMoney(invoice.totalIncludingTax.toString())}
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-slate-500">Đã trả</p>
            <p className="mt-1 text-xl font-bold text-emerald-700">
              {formatMoney(paid.toString())}
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-slate-500">Còn phải trả</p>
            <p className="mt-1 text-xl font-bold text-amber-700">
              {formatMoney(outstanding.toString())}
            </p>
          </Card>
        </div>
      ) : null}

      <Card className="p-6">
        <h2 className="mb-3 text-sm font-semibold text-slate-900">
          Dòng hóa đơn ({invoice.items.length})
        </h2>
        {invoice.items.length > 0 ? (
          <table className="mb-4 w-full">
            <thead className="border-b border-slate-200">
              <tr>
                <Th>Nội dung</Th>
                <Th className="text-right">SL</Th>
                <Th className="text-right">Đơn giá chưa VAT</Th>
                <Th className="text-right">Thành tiền có VAT</Th>
                {canWrite && invoice.status === "DRAFT" ? <Th /> : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {invoice.items.map((item) => {
                const excl = roundMoney(
                  d(item.quantity).times(d(item.unitPriceExcludingTax)),
                );
                return (
                  <tr key={item.id}>
                    <Td>
                      {item.description}
                      {item.tenderItem ? (
                        <span className="block text-[11px] text-slate-400">
                          [{item.tenderItem.tender.code}]{" "}
                          {item.tenderItem.itemCode}
                        </span>
                      ) : null}
                    </Td>
                    <Td className="text-right">
                      {formatQty(item.quantity.toString())} {item.unit ?? ""}
                    </Td>
                    <Td className="text-right">
                      {formatMoney(item.unitPriceExcludingTax.toString())}
                    </Td>
                    <Td className="text-right font-medium">
                      {formatMoney(excl.plus(d(item.taxAmount)).toString())}
                    </Td>
                    {canWrite && invoice.status === "DRAFT" ? (
                      <Td>
                        <form
                          action={async () => {
                            "use server";
                            await deleteSupplierInvoiceItemAction(
                              invoice.id,
                              item.id,
                            );
                          }}
                        >
                          <button className="text-xs text-red-500 hover:underline">
                            Xóa
                          </button>
                        </form>
                      </Td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <p className="mb-4 text-sm text-slate-400">Chưa có dòng nào</p>
        )}

        {canWrite && invoice.status === "DRAFT" ? (
          <InvoiceItemForm
            action={addSupplierInvoiceItemAction.bind(null, invoice.id)}
            itemOptions={itemOptions}
            requireDescription
          />
        ) : null}
      </Card>

      {invoice.paymentAllocations.length > 0 ||
      invoice.advanceAllocations.length > 0 ? (
        <Card className="p-6">
          <h2 className="mb-3 text-sm font-semibold text-slate-900">
            Lịch sử thanh toán
          </h2>
          <table className="w-full">
            <thead className="border-b border-slate-200">
              <tr>
                <Th>Chứng từ</Th>
                <Th>Ngày</Th>
                <Th className="text-right">Số tiền</Th>
                <Th>Trạng thái</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {invoice.paymentAllocations.map((allocation) => (
                <tr key={allocation.id}>
                  <Td>
                    <Link
                      href={`/finance/payments/${allocation.supplierPayment.id}`}
                      className="text-blue-600 hover:underline"
                    >
                      Phiếu chi {allocation.supplierPayment.paymentNumber}
                    </Link>
                  </Td>
                  <Td>{formatDate(allocation.supplierPayment.paymentDate)}</Td>
                  <Td className="text-right">
                    {formatMoney(allocation.amount.toString())}
                  </Td>
                  <Td>
                    <StatusBadge status={allocation.supplierPayment.status} />
                  </Td>
                </tr>
              ))}
              {invoice.advanceAllocations.map((allocation) => (
                <tr key={allocation.id}>
                  <Td>
                    <Link
                      href={`/finance/advances/${allocation.advance.id}`}
                      className="text-blue-600 hover:underline"
                    >
                      Tạm ứng {allocation.advance.advanceNumber}
                    </Link>
                  </Td>
                  <Td>{formatDate(allocation.advance.advanceDate)}</Td>
                  <Td className="text-right">
                    {formatMoney(allocation.amount.toString())}
                  </Td>
                  <Td>
                    <StatusBadge status={allocation.advance.status} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : null}

      {canConfirm && invoice.status !== "CANCELLED" ? (
        <Card className="p-6">
          <h2 className="mb-2 text-sm font-semibold text-red-700">
            Hủy hóa đơn
          </h2>
          <CancelForm
            label="Hủy hóa đơn"
            action={cancelSupplierInvoiceAction.bind(null, invoice.id)}
          />
        </Card>
      ) : null}
    </div>
  );
}
