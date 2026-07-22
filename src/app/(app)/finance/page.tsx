import type { Metadata } from "next";
import Link from "next/link";
import { requirePermission } from "@/modules/auth/session";
import {
  AGING_BUCKET_LABELS,
  computePayableAging,
  computeReceivableAging,
  DEBT_STATUS_LABELS,
  type AgingSummary,
} from "@/modules/payments/aging";
import { formatDate, formatMoney } from "@/lib/format";
import { Card, LinkButton, PageHeader, Td, Th } from "@/components/ui";

export const metadata: Metadata = { title: "Công nợ" };
export const dynamic = "force-dynamic";

const STATUS_COLORS: Record<string, string> = {
  NOT_DUE: "bg-slate-100 text-slate-600",
  DUE_SOON: "bg-amber-50 text-amber-700",
  DUE: "bg-orange-50 text-orange-700",
  OVERDUE: "bg-red-50 text-red-700",
  PAID: "bg-emerald-50 text-emerald-700",
};

function AgingTable({
  summary,
  title,
  detailBase,
}: {
  summary: AgingSummary;
  title: string;
  detailBase: string;
}) {
  const openRows = summary.rows.filter((row) => row.outstanding.greaterThan(0));
  return (
    <Card className="p-6">
      <h2 className="mb-1 text-sm font-semibold text-slate-900">{title}</h2>
      <div className="mb-3 flex flex-wrap gap-4 text-xs text-slate-500">
        {(Object.keys(summary.buckets) as (keyof typeof summary.buckets)[]).map(
          (bucket) => (
            <span key={bucket}>
              {AGING_BUCKET_LABELS[bucket]}:{" "}
              <strong>{formatMoney(summary.buckets[bucket].toString())}</strong>
            </span>
          ),
        )}
        {summary.totalRetentionHeld.greaterThan(0) ? (
          <span>
            Giữ lại:{" "}
            <strong>{formatMoney(summary.totalRetentionHeld.toString())}</strong>
          </span>
        ) : null}
      </div>
      {openRows.length > 0 ? (
        <table className="w-full">
          <thead className="border-b border-slate-200">
            <tr>
              <Th>Hóa đơn</Th>
              <Th>Đối tác</Th>
              <Th>Hạn</Th>
              <Th className="text-right">Còn lại</Th>
              <Th className="text-right">Quá hạn (ngày)</Th>
              <Th>Trạng thái</Th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {openRows.map((row) => (
              <tr key={row.invoiceId} className="hover:bg-slate-50">
                <Td>
                  <Link
                    href={`${detailBase}/${row.invoiceId}`}
                    className="font-medium text-blue-600 hover:underline"
                  >
                    {row.invoiceNumber}
                  </Link>
                  {row.tenderCode ? (
                    <span className="block text-[11px] text-slate-400">
                      Gói {row.tenderCode}
                    </span>
                  ) : null}
                </Td>
                <Td>{row.partnerName}</Td>
                <Td>{formatDate(row.dueDate)}</Td>
                <Td className="text-right font-medium">
                  {formatMoney(row.outstanding.toString())}
                  {row.retentionHeld.greaterThan(0) ? (
                    <span className="block text-[10px] text-amber-600">
                      gồm giữ lại {formatMoney(row.retentionHeld.toString())}
                    </span>
                  ) : null}
                </Td>
                <Td className="text-right">
                  {row.daysOverdue > 0 ? row.daysOverdue : "—"}
                </Td>
                <Td>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${STATUS_COLORS[row.status]}`}
                  >
                    {DEBT_STATUS_LABELS[row.status]}
                  </span>
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="text-sm text-slate-400">Không còn khoản nào chưa tất toán</p>
      )}
    </Card>
  );
}

export default async function FinancePage() {
  const ctx = await requirePermission("finance.read");
  const [receivables, payables] = await Promise.all([
    computeReceivableAging(ctx),
    computePayableAging(ctx),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Công nợ & thanh toán"
        subtitle="Tính từ hóa đơn và chứng từ thanh toán đã xác nhận"
        actions={
          <div className="flex gap-2">
            <LinkButton href="/finance/receipts" variant="secondary">
              Phiếu thu
            </LinkButton>
            <LinkButton href="/finance/payments" variant="secondary">
              Phiếu chi
            </LinkButton>
            <LinkButton href="/finance/advances" variant="secondary">
              Tạm ứng
            </LinkButton>
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card className="p-4">
          <p className="text-xs text-slate-500">Tổng phải thu</p>
          <p className="mt-1 text-xl font-bold">
            {formatMoney(receivables.totalOutstanding.toString())}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500">Phải thu quá hạn</p>
          <p className="mt-1 text-xl font-bold text-red-700">
            {formatMoney(receivables.totalOverdue.toString())}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500">Tổng phải trả</p>
          <p className="mt-1 text-xl font-bold">
            {formatMoney(payables.totalOutstanding.toString())}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500">Phải trả quá hạn</p>
          <p className="mt-1 text-xl font-bold text-red-700">
            {formatMoney(payables.totalOverdue.toString())}
          </p>
        </Card>
      </div>

      <AgingTable
        summary={receivables}
        title="Phải thu khách hàng"
        detailBase="/invoices"
      />
      <AgingTable
        summary={payables}
        title="Phải trả nhà cung cấp"
        detailBase="/purchasing/invoices"
      />
    </div>
  );
}
