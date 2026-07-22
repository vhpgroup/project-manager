import type { Metadata } from "next";
import Link from "next/link";
import { requireAuth } from "@/modules/auth/session";
import { computeDashboard } from "@/modules/reporting/dashboard";
import { formatMoney } from "@/lib/format";
import { Card, DownloadLink, Kpi, Td, Th } from "@/components/ui";

export const metadata: Metadata = { title: "Tổng quan" };
export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const ctx = await requireAuth();
  const dashboard = await computeDashboard(ctx);
  const money = dashboard.financials;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Tổng quan</h1>
          <p className="mt-1 text-sm text-slate-500">
            Mọi chỉ số tính từ chứng từ đã xác nhận — bấm vào gói thầu để truy
            ngược về giao dịch nguồn
          </p>
        </div>
        <DownloadLink href="/api/exports/tenders">Xuất Excel</DownloadLink>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Kpi
          label="Gói đang thực hiện"
          value={`${dashboard.activeTenders}/${dashboard.totalTenders}`}
          icon="briefcase"
          tone="blue"
        />
        {money ? (
          <>
            <Kpi
              label="Tổng giá trị hợp đồng (có VAT)"
              value={formatMoney(money.totalContractValueIncludingTax.toString())}
              icon="file"
            />
            <Kpi
              label="Tổng phải thu"
              value={formatMoney(money.totalReceivable.toString())}
              icon="wallet"
              tone="amber"
            />
            <Kpi
              label="Tổng phải trả"
              value={formatMoney(money.totalPayable.toString())}
              icon="wallet"
              tone="amber"
            />
            <Kpi
              label="Đã thu (gồm tạm ứng)"
              value={formatMoney(money.totalCollected.toString())}
              icon="coins"
              tone="green"
            />
            <Kpi
              label="Đã chi (gồm tạm ứng)"
              value={formatMoney(money.totalPaid.toString())}
              icon="coins"
            />
            <Kpi
              label="Dòng tiền ròng"
              value={formatMoney(money.netCashFlow.toString())}
              icon="trend-up"
              tone={money.netCashFlow.isNegative() ? "red" : "green"}
            />
            <Kpi
              label="Phải thu quá hạn"
              value={formatMoney(money.overdueReceivable.toString())}
              icon="alert"
              tone="red"
            />
            <Kpi
              label="LN kế hoạch (trước thuế TNDN)"
              value={formatMoney(money.plannedProfit.toString())}
              icon="trend-up"
            />
            <Kpi
              label="LN cam kết"
              value={formatMoney(money.committedProfit.toString())}
              icon="trend-up"
            />
            <Kpi
              label="LN theo nghiệm thu"
              value={formatMoney(money.acceptedProfit.toString())}
              icon="check"
              tone="green"
            />
            <Kpi
              label="Khoản đến hạn/sắp đến hạn"
              value={formatMoney(money.dueSoon.toString())}
              icon="clock"
              tone="amber"
            />
          </>
        ) : (
          <Card className="col-span-3 p-4">
            <p className="text-sm text-slate-500">
              Các chỉ số tài chính (giá trị hợp đồng, công nợ, dòng tiền, lợi
              nhuận) chỉ hiển thị với vai trò có quyền xem tài chính
              (finance.read).
            </p>
          </Card>
        )}
      </div>

      {dashboard.tendersAtRisk.length > 0 ? (
        <Card className="p-6">
          <h2 className="mb-3 text-sm font-semibold text-red-700">
            ⚠ Gói có nguy cơ chậm ({dashboard.tendersAtRisk.length})
          </h2>
          <ul className="space-y-1">
            {dashboard.tendersAtRisk.map((tender) => (
              <li key={tender.id} className="text-sm">
                <Link
                  href={`/tenders/${tender.id}/items`}
                  className="font-medium text-blue-600 hover:underline"
                >
                  {tender.code}
                </Link>{" "}
                — {tender.name}{" "}
                <span className="text-xs text-red-600">
                  ({tender.lateItems} dòng quá hạn giao chưa đủ)
                </span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {money ? (
        <Card className="overflow-x-auto p-6">
          <h2 className="mb-3 text-sm font-semibold text-slate-900">
            Tài chính theo gói thầu (đang thực hiện)
          </h2>
          <table className="w-full min-w-[1000px]">
            <thead className="border-b border-slate-200">
              <tr>
                <Th>Gói thầu</Th>
                <Th className="text-right">Doanh thu chưa VAT</Th>
                <Th className="text-right">GV cam kết</Th>
                <Th className="text-right">Chi phí TT</Th>
                <Th className="text-right">LN kế hoạch</Th>
                <Th className="text-right">LN cam kết</Th>
                <Th className="text-right">LN nghiệm thu</Th>
                <Th className="text-right">Đã thu</Th>
                <Th className="text-right">Đã chi</Th>
                <Th className="text-right">Dòng tiền</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {money.tenders.map((tender) => (
                <tr key={tender.tenderId} className="hover:bg-slate-50">
                  <Td>
                    <Link
                      href={`/tenders/${tender.tenderId}/items`}
                      className="font-medium text-blue-600 hover:underline"
                    >
                      {tender.tenderCode}
                    </Link>
                    <span className="block max-w-56 truncate text-[11px] text-slate-400">
                      {tender.tenderName}
                    </span>
                  </Td>
                  <Td className="text-right">
                    {formatMoney(tender.contractRevenueExcludingTax.toString())}
                  </Td>
                  <Td className="text-right">
                    {formatMoney(tender.committedPurchaseCost.toString())}
                  </Td>
                  <Td className="text-right">
                    {formatMoney(tender.directCost.toString())}
                  </Td>
                  <Td className="text-right">
                    {formatMoney(tender.plannedProfit.toString())}
                  </Td>
                  <Td className="text-right">
                    {formatMoney(tender.committedProfit.toString())}
                  </Td>
                  <Td className="text-right font-medium text-emerald-700">
                    {formatMoney(tender.acceptedProfit.toString())}
                  </Td>
                  <Td className="text-right">
                    {formatMoney(tender.cashIn.toString())}
                  </Td>
                  <Td className="text-right">
                    {formatMoney(tender.cashOut.toString())}
                  </Td>
                  <Td
                    className={`text-right font-medium ${tender.netCashFlow.isNegative() ? "text-red-700" : "text-emerald-700"}`}
                  >
                    {formatMoney(tender.netCashFlow.toString())}
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-xs text-slate-400">
            Lợi nhuận là lợi nhuận quản trị trước thuế TNDN: doanh thu chưa VAT
            đầu ra − giá vốn chưa VAT được khấu trừ − chi phí trực tiếp (gồm
            VAT không được khấu trừ). Dòng tiền ≠ lợi nhuận.
          </p>
        </Card>
      ) : null}
    </div>
  );
}
