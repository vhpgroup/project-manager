import type { Metadata } from "next";
import Link from "next/link";
import { requirePermission } from "@/modules/auth/session";
import { hasPermission } from "@/modules/permissions/service";
import {
  getSalesInvoiceById,
  paidAmountOf,
} from "@/modules/invoicing/sales-service";
import { listTenderItems } from "@/modules/tenders/service";
import {
  addSalesInvoiceItemAction,
  cancelSalesInvoiceAction,
  confirmSalesInvoiceAction,
  deleteSalesInvoiceItemAction,
} from "@/modules/invoicing/actions";
import { d, roundMoney } from "@/lib/decimal";
import { formatDate, formatMoney, formatQty } from "@/lib/format";
import { Card, PageHeader, StatusBadge, Td, Th } from "@/components/ui";
import {
  CancelForm,
  ConfirmButton,
} from "@/app/(app)/tenders/[tenderId]/contracts/[contractId]/contract-actions";
import { InvoiceItemForm } from "./invoice-item-form";

export const metadata: Metadata = { title: "Hóa đơn đầu ra" };
export const dynamic = "force-dynamic";

export default async function SalesInvoiceDetailPage({
  params,
}: {
  params: Promise<{ invoiceId: string }>;
}) {
  const ctx = await requirePermission("invoice.read");
  const { invoiceId } = await params;
  const invoice = await getSalesInvoiceById(ctx, invoiceId);
  const canWrite = hasPermission(ctx, "invoice.write");
  const canConfirm = hasPermission(ctx, "invoice.confirm");

  const items = await listTenderItems(ctx, invoice.tenderId);
  const itemOptions = items.map((item) => ({
    id: item.id,
    label: `${item.itemCode} — ${item.itemName}`,
  }));

  const paid = paidAmountOf(invoice);
  const outstanding = d(invoice.totalIncludingTax).minus(paid);

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader
        title={`Hóa đơn ${invoice.invoiceNumber}`}
        subtitle={
          <span className="flex items-center gap-2">
            <StatusBadge status={invoice.status} />
            <span>
              KH: {invoice.customer.name} — Gói:{" "}
              <Link
                href={`/tenders/${invoice.tender.id}/invoicing`}
                className="text-blue-600 hover:underline"
              >
                {invoice.tender.code}
              </Link>{" "}
              — Ngày: {formatDate(invoice.invoiceDate)}
              {invoice.dueDate ? ` — Hạn: ${formatDate(invoice.dueDate)}` : ""}
            </span>
          </span>
        }
        actions={
          canConfirm && invoice.status === "DRAFT" ? (
            <ConfirmButton
              label="Xác nhận hóa đơn"
              action={confirmSalesInvoiceAction.bind(null, invoice.id)}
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
            <p className="text-xs text-slate-500">Đã thu</p>
            <p className="mt-1 text-xl font-bold text-emerald-700">
              {formatMoney(paid.toString())}
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-slate-500">Còn phải thu</p>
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
                <Th className="text-right">VAT</Th>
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
                          Dòng thầu: {item.tenderItem.itemCode}
                        </span>
                      ) : null}
                    </Td>
                    <Td className="text-right">
                      {formatQty(item.quantity.toString())} {item.unit ?? ""}
                    </Td>
                    <Td className="text-right">
                      {formatMoney(item.unitPriceExcludingTax.toString())}
                    </Td>
                    <Td className="text-right">
                      {formatMoney(item.taxAmount.toString())}
                    </Td>
                    <Td className="text-right font-medium">
                      {formatMoney(excl.plus(d(item.taxAmount)).toString())}
                    </Td>
                    {canWrite && invoice.status === "DRAFT" ? (
                      <Td>
                        <form
                          action={async () => {
                            "use server";
                            await deleteSalesInvoiceItemAction(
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
            action={addSalesInvoiceItemAction.bind(null, invoice.id)}
            itemOptions={itemOptions}
          />
        ) : null}
      </Card>

      {invoice.receiptAllocations.length > 0 ||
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
              {invoice.receiptAllocations.map((allocation) => (
                <tr key={allocation.id}>
                  <Td>
                    <Link
                      href={`/finance/receipts/${allocation.receipt.id}`}
                      className="text-blue-600 hover:underline"
                    >
                      Phiếu thu {allocation.receipt.receiptNumber}
                    </Link>
                  </Td>
                  <Td>{formatDate(allocation.receipt.receiptDate)}</Td>
                  <Td className="text-right">
                    {formatMoney(allocation.amount.toString())}
                  </Td>
                  <Td>
                    <StatusBadge status={allocation.receipt.status} />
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
          <p className="mb-3 text-xs text-slate-500">
            Không hủy được khi còn thanh toán/tạm ứng đã xác nhận phân bổ vào.
          </p>
          <CancelForm
            label="Hủy hóa đơn"
            action={cancelSalesInvoiceAction.bind(null, invoice.id)}
          />
        </Card>
      ) : null}
    </div>
  );
}
