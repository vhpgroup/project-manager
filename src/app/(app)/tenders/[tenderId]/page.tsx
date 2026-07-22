import type { Metadata } from "next";
import { requirePermission } from "@/modules/auth/session";
import { hasPermission } from "@/modules/permissions/service";
import { getTenderById } from "@/modules/tenders/service";
import { getReconciliationTable } from "@/modules/tenders/reconciliation";
import { listContracts } from "@/modules/contracts/service";
import { setTenderStatusAction } from "@/modules/tenders/actions";
import { formatDate, formatMoney } from "@/lib/format";
import { Card, StatusBadge } from "@/components/ui";

export const metadata: Metadata = { title: "Tổng quan gói thầu" };
export const dynamic = "force-dynamic";

export default async function TenderOverviewPage({
  params,
}: {
  params: Promise<{ tenderId: string }>;
}) {
  const ctx = await requirePermission("tender.read");
  const { tenderId } = await params;

  const [tender, reconciliation, contracts] = await Promise.all([
    getTenderById(ctx, tenderId),
    getReconciliationTable(ctx, tenderId),
    listContracts(ctx, tenderId),
  ]);

  const canConfirm = hasPermission(ctx, "tender.confirm");
  const confirmedContract = contracts.find(
    (contract) => contract.status === "CONFIRMED",
  );

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card className="p-4">
          <p className="text-xs text-slate-500">Số mặt hàng</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {reconciliation.totals.itemCount}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500">Giá trị chưa VAT</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {reconciliation.totals.totalRevenueExcludingTax
              ? formatMoney(reconciliation.totals.totalRevenueExcludingTax.toString())
              : "—"}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500">Tiền VAT</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {reconciliation.totals.totalTaxAmount
              ? formatMoney(reconciliation.totals.totalTaxAmount.toString())
              : "—"}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500">Giá trị có VAT</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {reconciliation.totals.totalRevenueIncludingTax
              ? formatMoney(reconciliation.totals.totalRevenueIncludingTax.toString())
              : "—"}
          </p>
        </Card>
      </div>

      <Card className="p-6">
        <h2 className="text-sm font-semibold text-slate-900">Thông tin chung</h2>
        <dl className="mt-3 grid grid-cols-1 gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
          <div className="flex justify-between gap-4">
            <dt className="text-slate-500">Số quyết định trúng thầu</dt>
            <dd className="text-right">{tender.awardDecisionNumber ?? "—"}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-slate-500">Ngày trúng thầu</dt>
            <dd className="text-right">{formatDate(tender.awardDate)}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-slate-500">Số lô</dt>
            <dd className="text-right">{tender.lots.length}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-slate-500">Hợp đồng</dt>
            <dd className="text-right">
              {confirmedContract
                ? `${confirmedContract.contractNumber} (đã xác nhận)`
                : contracts.length > 0
                  ? `${contracts.length} bản nháp`
                  : "Chưa có"}
            </dd>
          </div>
        </dl>
        {tender.description ? (
          <p className="mt-3 border-t border-slate-100 pt-3 text-sm text-slate-600">
            {tender.description}
          </p>
        ) : null}
      </Card>

      <Card className="p-6">
        <h2 className="text-sm font-semibold text-slate-900">
          Tiến độ nghiệp vụ (theo dòng hàng, tính từ chứng từ đã xác nhận)
        </h2>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-lg bg-slate-50 p-3">
            <p className="text-xs text-slate-500">Mua hàng — đã nhận đủ</p>
            <p className="mt-1 text-lg font-bold">
              {
                reconciliation.rows.filter(
                  (row) => row.purchasingStatus === "FULLY_RECEIVED",
                ).length
              }
              /{reconciliation.rows.length} dòng
            </p>
          </div>
          <div className="rounded-lg bg-slate-50 p-3">
            <p className="text-xs text-slate-500">Giao hàng — đã giao đủ</p>
            <p className="mt-1 text-lg font-bold">
              {
                reconciliation.rows.filter(
                  (row) => row.deliveryStatus === "FULLY_DELIVERED",
                ).length
              }
              /{reconciliation.rows.length} dòng
            </p>
          </div>
          <div className="rounded-lg bg-slate-50 p-3">
            <p className="text-xs text-slate-500">Nghiệm thu — đã đủ</p>
            <p className="mt-1 text-lg font-bold">
              {
                reconciliation.rows.filter(
                  (row) => row.acceptanceStatus === "FULLY_ACCEPTED",
                ).length
              }
              /{reconciliation.rows.length} dòng
            </p>
          </div>
        </div>
        <p className="mt-3 text-xs text-slate-400">
          Hóa đơn và công nợ kích hoạt ở Phase 4; lợi nhuận và dòng tiền ở
          Phase 5.
        </p>
      </Card>

      {canConfirm ? (
        <Card className="p-6">
          <h2 className="text-sm font-semibold text-slate-900">
            Trạng thái quản lý
          </h2>
          <div className="mt-3 flex items-center gap-3">
            <StatusBadge status={tender.status} />
            <div className="flex gap-2">
              {tender.status !== "ACTIVE" ? (
                <form
                  action={async () => {
                    "use server";
                    await setTenderStatusAction(tenderId, "ACTIVE");
                  }}
                >
                  <button className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium hover:bg-slate-50">
                    Chuyển về Đang thực hiện
                  </button>
                </form>
              ) : null}
              {tender.status !== "COMPLETED" ? (
                <form
                  action={async () => {
                    "use server";
                    await setTenderStatusAction(tenderId, "COMPLETED");
                  }}
                >
                  <button className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium hover:bg-slate-50">
                    Đánh dấu Hoàn thành
                  </button>
                </form>
              ) : null}
              {tender.status !== "CANCELLED" ? (
                <form
                  action={async () => {
                    "use server";
                    await setTenderStatusAction(tenderId, "CANCELLED");
                  }}
                >
                  <button className="rounded-md border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50">
                    Hủy gói thầu
                  </button>
                </form>
              ) : null}
            </div>
          </div>
        </Card>
      ) : null}
    </div>
  );
}
