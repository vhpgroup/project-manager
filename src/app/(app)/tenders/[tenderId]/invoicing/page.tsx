import type { Metadata } from "next";
import Link from "next/link";
import { requirePermission } from "@/modules/auth/session";
import { hasPermission } from "@/modules/permissions/service";
import { listSalesInvoices } from "@/modules/invoicing/sales-service";
import { tenderInvoicingTotals } from "@/modules/invoicing/aggregates";
import {
  listGuarantees,
  listRetentions,
} from "@/modules/payments/extras-service";
import {
  createGuaranteeAction,
  createRetentionAction,
  releaseRetentionAction,
  setGuaranteeStatusAction,
} from "@/modules/payments/actions";
import { createSalesInvoiceAction } from "@/modules/invoicing/actions";
import { formatDate, formatMoney } from "@/lib/format";
import { Card, EmptyState, StatusBadge, Td, Th } from "@/components/ui";
import {
  GuaranteeForm,
  RetentionForm,
  SalesInvoiceForm,
} from "./invoicing-forms";

export const metadata: Metadata = { title: "Hóa đơn & thanh toán" };
export const dynamic = "force-dynamic";

const GUARANTEE_TYPE_LABELS: Record<string, string> = {
  BID: "Dự thầu",
  PERFORMANCE: "Thực hiện HĐ",
  ADVANCE_REFUND: "Hoàn tạm ứng",
  WARRANTY: "Bảo hành",
};

export default async function TenderInvoicingPage({
  params,
}: {
  params: Promise<{ tenderId: string }>;
}) {
  const ctx = await requirePermission("invoice.read");
  const { tenderId } = await params;

  const canWriteInvoice = hasPermission(ctx, "invoice.write");
  const canPayment = hasPermission(ctx, "payment.read");
  const canWritePayment = hasPermission(ctx, "payment.write");
  const canConfirmPayment = hasPermission(ctx, "payment.confirm");

  const [invoices, totals, retentions, guarantees] = await Promise.all([
    listSalesInvoices(ctx, { tenderId }),
    tenderInvoicingTotals(ctx.organizationId, tenderId),
    canPayment ? listRetentions(ctx, tenderId) : Promise.resolve([]),
    canPayment ? listGuarantees(ctx, tenderId) : Promise.resolve([]),
  ]);

  const confirmedInvoiceOptions = invoices
    .filter((invoice) => invoice.status === "CONFIRMED")
    .map((invoice) => ({ id: invoice.id, label: invoice.invoiceNumber }));

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-3 gap-4">
        <Card className="p-4">
          <p className="text-xs text-slate-500">Đã xuất hóa đơn (có VAT)</p>
          <p className="mt-1 text-xl font-bold">
            {formatMoney(totals.invoicedIncludingTax.toString())}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500">Đã thu</p>
          <p className="mt-1 text-xl font-bold text-emerald-700">
            {formatMoney(totals.collectedIncludingTax.toString())}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500">Còn phải thu</p>
          <p className="mt-1 text-xl font-bold text-amber-700">
            {formatMoney(totals.outstandingIncludingTax.toString())}
          </p>
        </Card>
      </div>

      <Card className="p-6">
        <h2 className="mb-3 text-sm font-semibold text-slate-900">
          Hóa đơn đầu ra ({invoices.length})
        </h2>
        {invoices.length > 0 ? (
          <table className="mb-4 w-full">
            <thead className="border-b border-slate-200">
              <tr>
                <Th>Số hóa đơn</Th>
                <Th>Ngày</Th>
                <Th>Hạn thanh toán</Th>
                <Th className="text-right">Giá trị có VAT</Th>
                <Th>Trạng thái</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {invoices.map((invoice) => (
                <tr key={invoice.id} className="hover:bg-slate-50">
                  <Td>
                    <Link
                      href={`/invoices/${invoice.id}`}
                      className="font-medium text-blue-600 hover:underline"
                    >
                      {invoice.invoiceNumber}
                    </Link>
                  </Td>
                  <Td>{formatDate(invoice.invoiceDate)}</Td>
                  <Td>{formatDate(invoice.dueDate)}</Td>
                  <Td className="text-right">
                    {invoice.status === "CONFIRMED"
                      ? formatMoney(invoice.totalIncludingTax.toString())
                      : "—"}
                  </Td>
                  <Td>
                    <StatusBadge status={invoice.status} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <EmptyState message="Chưa có hóa đơn nào" />
        )}
        {canWriteInvoice ? (
          <div className="rounded-lg border border-dashed border-slate-300 p-4">
            <SalesInvoiceForm
              action={createSalesInvoiceAction.bind(null, tenderId)}
            />
          </div>
        ) : null}
      </Card>

      {canPayment ? (
        <Card className="p-6">
          <h2 className="mb-1 text-sm font-semibold text-slate-900">
            Khoản giữ lại ({retentions.length})
          </h2>
          <p className="mb-3 text-xs text-slate-500">
            Khoản giữ lại đang giữ không tính vào nợ quá hạn thông thường.
          </p>
          {retentions.length > 0 ? (
            <table className="mb-4 w-full">
              <thead className="border-b border-slate-200">
                <tr>
                  <Th>Diễn giải</Th>
                  <Th>Hóa đơn</Th>
                  <Th className="text-right">Số tiền</Th>
                  <Th>Dự kiến giải tỏa</Th>
                  <Th>Trạng thái</Th>
                  {canConfirmPayment ? <Th /> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {retentions.map((retention) => (
                  <tr key={retention.id}>
                    <Td>{retention.description ?? "—"}</Td>
                    <Td>{retention.salesInvoice?.invoiceNumber ?? "Mức gói"}</Td>
                    <Td className="text-right">
                      {formatMoney(retention.amount.toString())}
                    </Td>
                    <Td>{formatDate(retention.expectedReleaseDate)}</Td>
                    <Td>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                          retention.status === "HELD"
                            ? "bg-amber-50 text-amber-700"
                            : retention.status === "RELEASED"
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        {retention.status === "HELD"
                          ? "Đang giữ"
                          : retention.status === "RELEASED"
                            ? "Đã giải tỏa"
                            : "Đã hủy"}
                      </span>
                    </Td>
                    {canConfirmPayment ? (
                      <Td>
                        {retention.status === "HELD" ? (
                          <form
                            action={async () => {
                              "use server";
                              await releaseRetentionAction(
                                tenderId,
                                retention.id,
                              );
                            }}
                          >
                            <button className="text-xs text-emerald-600 hover:underline">
                              Giải tỏa
                            </button>
                          </form>
                        ) : null}
                      </Td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="mb-4 text-sm text-slate-400">Chưa có khoản giữ lại</p>
          )}
          {canWritePayment ? (
            <div className="rounded-lg border border-dashed border-slate-300 p-4">
              <RetentionForm
                action={createRetentionAction.bind(null, tenderId)}
                invoiceOptions={confirmedInvoiceOptions}
              />
            </div>
          ) : null}
        </Card>
      ) : null}

      {canPayment ? (
        <Card className="p-6">
          <h2 className="mb-3 text-sm font-semibold text-slate-900">
            Bảo lãnh ({guarantees.length})
          </h2>
          {guarantees.length > 0 ? (
            <table className="mb-4 w-full">
              <thead className="border-b border-slate-200">
                <tr>
                  <Th>Số bảo lãnh</Th>
                  <Th>Loại</Th>
                  <Th>Ngân hàng</Th>
                  <Th className="text-right">Giá trị</Th>
                  <Th>Hết hạn</Th>
                  <Th>Trạng thái</Th>
                  {canConfirmPayment ? <Th /> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {guarantees.map((guarantee) => (
                  <tr key={guarantee.id}>
                    <Td className="font-medium">{guarantee.guaranteeNumber}</Td>
                    <Td>
                      {GUARANTEE_TYPE_LABELS[guarantee.guaranteeType] ??
                        guarantee.guaranteeType}
                    </Td>
                    <Td>{guarantee.issuer ?? "—"}</Td>
                    <Td className="text-right">
                      {formatMoney(guarantee.amount.toString())}
                    </Td>
                    <Td>{formatDate(guarantee.expiryDate)}</Td>
                    <Td>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                          guarantee.status === "ACTIVE"
                            ? "bg-blue-50 text-blue-700"
                            : guarantee.status === "RELEASED"
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        {guarantee.status === "ACTIVE"
                          ? "Đang hiệu lực"
                          : guarantee.status === "RELEASED"
                            ? "Đã giải tỏa"
                            : "Đã hủy"}
                      </span>
                    </Td>
                    {canConfirmPayment ? (
                      <Td>
                        {guarantee.status === "ACTIVE" ? (
                          <form
                            action={async () => {
                              "use server";
                              await setGuaranteeStatusAction(
                                tenderId,
                                guarantee.id,
                                "RELEASED",
                              );
                            }}
                          >
                            <button className="text-xs text-emerald-600 hover:underline">
                              Giải tỏa
                            </button>
                          </form>
                        ) : null}
                      </Td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="mb-4 text-sm text-slate-400">Chưa có bảo lãnh</p>
          )}
          {canWritePayment ? (
            <div className="rounded-lg border border-dashed border-slate-300 p-4">
              <GuaranteeForm action={createGuaranteeAction.bind(null, tenderId)} />
            </div>
          ) : null}
        </Card>
      ) : null}
    </div>
  );
}
