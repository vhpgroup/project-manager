import type { Metadata } from "next";
import Link from "next/link";
import { requirePermission } from "@/modules/auth/session";
import { hasPermission } from "@/modules/permissions/service";
import { getTenderById } from "@/modules/tenders/service";
import {
  ACCEPTANCE_STATUS_LABELS,
  DELIVERY_STATUS_LABELS,
  getReconciliationTable,
  PURCHASING_STATUS_LABELS,
} from "@/modules/tenders/reconciliation";
import {
  addLotAction,
  deleteItemAction,
  deleteLotAction,
} from "@/modules/tenders/actions";
import { formatDate, formatMoney, formatQty } from "@/lib/format";
import { Card, DownloadLink, EmptyState, LinkButton, Td, Th } from "@/components/ui";
import { LotForm } from "./lot-form";

export const metadata: Metadata = { title: "Hàng hóa & đối soát" };
export const dynamic = "force-dynamic";

const STATUS_COLORS: Record<string, string> = {
  NOT_ORDERED: "bg-slate-100 text-slate-500",
  PARTIALLY_ORDERED: "bg-amber-50 text-amber-700",
  FULLY_ORDERED: "bg-blue-50 text-blue-700",
  PARTIALLY_RECEIVED: "bg-violet-50 text-violet-700",
  FULLY_RECEIVED: "bg-emerald-50 text-emerald-700",
  NOT_DELIVERED: "bg-slate-100 text-slate-500",
  PARTIALLY_DELIVERED: "bg-amber-50 text-amber-700",
  FULLY_DELIVERED: "bg-emerald-50 text-emerald-700",
  NOT_ACCEPTED: "bg-slate-100 text-slate-500",
  PARTIALLY_ACCEPTED: "bg-amber-50 text-amber-700",
  FULLY_ACCEPTED: "bg-emerald-50 text-emerald-700",
};

export default async function TenderItemsPage({
  params,
}: {
  params: Promise<{ tenderId: string }>;
}) {
  const ctx = await requirePermission("tender.read");
  const { tenderId } = await params;

  const [tender, reconciliation] = await Promise.all([
    getTenderById(ctx, tenderId),
    getReconciliationTable(ctx, tenderId),
  ]);
  const canWrite = hasPermission(ctx, "tender.write");
  const addLot = addLotAction.bind(null, tenderId);
  const { includesMoney, includesCost } = reconciliation;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-500">
          {reconciliation.totals.itemCount} mặt hàng
          {reconciliation.totals.totalRevenueIncludingTax
            ? ` — tổng giá trị có VAT: ${formatMoney(reconciliation.totals.totalRevenueIncludingTax.toString())} đ`
            : ""}
        </p>
        <div className="flex gap-2">
          <DownloadLink href={`/api/exports/tenders/${tenderId}`}>
            Xuất Excel
          </DownloadLink>
          {canWrite ? (
            <>
              <LinkButton href={`/tenders/${tenderId}/import`} variant="secondary">
                Nhập từ Excel
              </LinkButton>
              <LinkButton href={`/tenders/${tenderId}/items/new`}>
                + Thêm mặt hàng
              </LinkButton>
            </>
          ) : null}
        </div>
      </div>

      {includesCost &&
      reconciliation.totals.totalPlannedCost &&
      reconciliation.totals.totalCommittedCost ? (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Card className="p-4">
            <p className="text-xs text-slate-500">Giá vốn kế hoạch</p>
            <p className="mt-1 text-lg font-bold">
              {formatMoney(reconciliation.totals.totalPlannedCost.toString())}
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-slate-500">Giá vốn cam kết (PO)</p>
            <p className="mt-1 text-lg font-bold">
              {formatMoney(reconciliation.totals.totalCommittedCost.toString())}
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-slate-500">Doanh thu chưa VAT</p>
            <p className="mt-1 text-lg font-bold">
              {reconciliation.totals.totalRevenueExcludingTax
                ? formatMoney(
                    reconciliation.totals.totalRevenueExcludingTax.toString(),
                  )
                : "—"}
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-slate-500">
              Chênh lệch DT − giá vốn cam kết
            </p>
            <p className="mt-1 text-lg font-bold">
              {reconciliation.totals.totalRevenueExcludingTax
                ? formatMoney(
                    reconciliation.totals.totalRevenueExcludingTax
                      .minus(reconciliation.totals.totalCommittedCost)
                      .toString(),
                  )
                : "—"}
            </p>
          </Card>
        </div>
      ) : null}

      <Card className="overflow-x-auto">
        {reconciliation.rows.length === 0 ? (
          <EmptyState
            message="Chưa có mặt hàng nào — thêm thủ công hoặc nhập từ Excel"
            action={
              canWrite ? (
                <div className="flex gap-2">
                  <LinkButton href={`/tenders/${tenderId}/import`} variant="secondary">
                    Nhập từ Excel
                  </LinkButton>
                  <LinkButton href={`/tenders/${tenderId}/items/new`}>
                    Thêm mặt hàng
                  </LinkButton>
                </div>
              ) : undefined
            }
          />
        ) : (
          <table className="w-full min-w-[1250px]">
            <thead className="border-b border-slate-200 bg-slate-50">
              <tr>
                <Th>Mã / Tên hàng hóa</Th>
                <Th>ĐVT</Th>
                <Th className="text-right">SL hiệu lực</Th>
                <Th className="text-right">Đã đặt mua</Th>
                <Th className="text-right">Đã nhận (ròng)</Th>
                <Th className="text-right">Đang giữ</Th>
                <Th className="text-right">Đã giao</Th>
                <Th className="text-right">Đã ng.thu</Th>
                <Th>Trạng thái</Th>
                {includesCost ? (
                  <>
                    <Th className="text-right">Giá vốn KH</Th>
                    <Th className="text-right">Giá vốn cam kết</Th>
                  </>
                ) : null}
                {includesMoney ? (
                  <Th className="text-right">Thành tiền có VAT</Th>
                ) : null}
                <Th>Hạn giao</Th>
                {canWrite ? <Th /> : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {reconciliation.rows.map((row) => (
                <tr key={row.itemId} className="align-top hover:bg-slate-50">
                  <Td className="max-w-xs">
                    {canWrite ? (
                      <Link
                        href={`/tenders/${tenderId}/items/${row.itemId}/edit`}
                        className="font-medium text-blue-600 hover:underline"
                      >
                        {row.itemCode}
                      </Link>
                    ) : (
                      <span className="font-medium">{row.itemCode}</span>
                    )}
                    <span className="block text-xs text-slate-500">
                      {row.itemName}
                    </span>
                    <span className="block text-[11px] text-slate-400">
                      {row.lotCode ? `Lô ${row.lotCode}` : ""}
                      {row.effectiveModel ? ` · ${row.effectiveModel}` : ""}
                      {row.serialTrackingRequired ? " · serial" : ""}
                    </span>
                    {row.warnings.map((warning) => (
                      <span
                        key={warning}
                        className="mt-0.5 mr-1 inline-block rounded bg-red-50 px-1.5 py-0.5 text-[11px] font-medium text-red-700"
                      >
                        {warning}
                      </span>
                    ))}
                  </Td>
                  <Td>{row.unit}</Td>
                  <Td className="text-right">
                    <span className={row.amended ? "font-semibold text-amber-700" : ""}>
                      {formatQty(row.effectiveQuantity.toString())}
                    </span>
                    {row.amended ? (
                      <span className="block text-[10px] text-amber-600">
                        gốc {formatQty(row.contractQuantity.toString())}
                      </span>
                    ) : null}
                  </Td>
                  <Td className="text-right">
                    <Link
                      href={`/tenders/${tenderId}/items/${row.itemId}/transactions`}
                      className="hover:underline"
                      title="Xem giao dịch nguồn"
                    >
                      {formatQty(row.orderedQuantity.toString())}
                    </Link>
                    <span className="block text-[10px] text-slate-400">
                      còn {formatQty(row.remainingToOrder.toString())}
                    </span>
                  </Td>
                  <Td className="text-right">
                    <Link
                      href={`/tenders/${tenderId}/items/${row.itemId}/transactions`}
                      className="hover:underline"
                      title="Xem giao dịch nguồn"
                    >
                      {formatQty(row.receivedQuantity.toString())}
                    </Link>
                    {row.supplierReturnedQuantity.greaterThan(0) ? (
                      <span className="block text-[10px] text-red-500">
                        đã trả {formatQty(row.supplierReturnedQuantity.toString())}
                      </span>
                    ) : null}
                  </Td>
                  <Td className="text-right">
                    {formatQty(row.onHandQuantity.toString())}
                  </Td>
                  <Td className="text-right">
                    <Link
                      href={`/tenders/${tenderId}/items/${row.itemId}/transactions`}
                      className="hover:underline"
                      title="Xem giao dịch nguồn"
                    >
                      {formatQty(row.netDeliveredQuantity.toString())}
                    </Link>
                    <span className="block text-[10px] text-slate-400">
                      còn {formatQty(row.remainingToDeliver.toString())}
                    </span>
                  </Td>
                  <Td className="text-right">
                    <Link
                      href={`/tenders/${tenderId}/items/${row.itemId}/transactions`}
                      className="hover:underline"
                      title="Xem giao dịch nguồn"
                    >
                      {formatQty(row.acceptedQuantity.toString())}
                    </Link>
                    <span className="block text-[10px] text-slate-400">
                      còn {formatQty(row.remainingToAccept.toString())}
                    </span>
                  </Td>
                  <Td>
                    <span
                      className={`inline-block rounded px-1.5 py-0.5 text-[11px] font-medium ${STATUS_COLORS[row.purchasingStatus] ?? ""}`}
                    >
                      {PURCHASING_STATUS_LABELS[row.purchasingStatus]}
                    </span>
                    <span
                      className={`mt-0.5 block w-fit rounded px-1.5 py-0.5 text-[11px] font-medium ${STATUS_COLORS[row.deliveryStatus] ?? ""}`}
                    >
                      {DELIVERY_STATUS_LABELS[row.deliveryStatus]}
                    </span>
                    <span
                      className={`mt-0.5 block w-fit rounded px-1.5 py-0.5 text-[11px] font-medium ${STATUS_COLORS[row.acceptanceStatus] ?? ""}`}
                    >
                      {ACCEPTANCE_STATUS_LABELS[row.acceptanceStatus]}
                    </span>
                  </Td>
                  {includesCost ? (
                    <>
                      <Td className="text-right">
                        {row.plannedCost && row.plannedCost.greaterThan(0)
                          ? formatMoney(row.plannedCost.toString())
                          : "—"}
                      </Td>
                      <Td className="text-right">
                        {row.committedCost && row.committedCost.greaterThan(0)
                          ? formatMoney(row.committedCost.toString())
                          : "—"}
                      </Td>
                    </>
                  ) : null}
                  {includesMoney ? (
                    <Td className="text-right font-medium">
                      {row.revenueIncludingTax
                        ? formatMoney(row.revenueIncludingTax.toString())
                        : "—"}
                    </Td>
                  ) : null}
                  <Td>{formatDate(row.deliveryDeadline)}</Td>
                  {canWrite ? (
                    <Td>
                      <form
                        action={async () => {
                          "use server";
                          await deleteItemAction(tenderId, row.itemId);
                        }}
                      >
                        <button
                          type="submit"
                          className="text-xs text-red-500 hover:underline"
                        >
                          Xóa
                        </button>
                      </form>
                    </Td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <Card className="p-6">
        <h2 className="mb-3 text-sm font-semibold text-slate-900">
          Lô ({tender.lots.length})
        </h2>
        {tender.lots.length > 0 ? (
          <ul className="mb-4 space-y-1">
            {tender.lots.map((lot) => (
              <li
                key={lot.id}
                className="flex items-center justify-between rounded-md bg-slate-50 px-3 py-2 text-sm"
              >
                <span>
                  <span className="font-medium">{lot.code}</span>
                  <span className="text-slate-500"> — {lot.name}</span>
                </span>
                {canWrite ? (
                  <form
                    action={async () => {
                      "use server";
                      await deleteLotAction(tenderId, lot.id);
                    }}
                  >
                    <button className="text-xs text-red-500 hover:underline">
                      Xóa
                    </button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mb-4 text-sm text-slate-400">
            Gói thầu chưa chia lô (không bắt buộc)
          </p>
        )}
        {canWrite ? <LotForm action={addLot} /> : null}
      </Card>
    </div>
  );
}
