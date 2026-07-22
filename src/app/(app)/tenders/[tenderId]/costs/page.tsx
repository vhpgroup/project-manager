import type { Metadata } from "next";
import { requirePermission } from "@/modules/auth/session";
import { hasPermission } from "@/modules/permissions/service";
import {
  effectiveCostAmount,
  listCostCategories,
  listDirectCosts,
} from "@/modules/costs/service";
import { listTenderItems } from "@/modules/tenders/service";
import { getTenderById } from "@/modules/tenders/service";
import { listSuppliers } from "@/modules/suppliers/service";
import {
  cancelDirectCostAction,
  confirmDirectCostAction,
  createCostCategoryAction,
  createDirectCostAction,
  setManualAllocationsAction,
} from "@/modules/costs/actions";
import { d, ZERO } from "@/lib/decimal";
import { formatDate, formatMoney } from "@/lib/format";
import { Card, EmptyState, StatusBadge } from "@/components/ui";
import {
  CancelForm,
  ConfirmButton,
} from "@/app/(app)/tenders/[tenderId]/contracts/[contractId]/contract-actions";
import { AllocationEditor } from "@/components/allocation-editor";
import { CostCategoryForm, DirectCostForm } from "./cost-forms";

export const metadata: Metadata = { title: "Chi phí trực tiếp" };
export const dynamic = "force-dynamic";

const METHOD_LABELS: Record<string, string> = {
  MANUAL: "Nhập tay",
  BY_VALUE: "Theo giá trị",
  BY_QUANTITY: "Theo số lượng",
};

export default async function TenderCostsPage({
  params,
}: {
  params: Promise<{ tenderId: string }>;
}) {
  const ctx = await requirePermission("cost.read");
  const { tenderId } = await params;

  const [tender, costs, categories, items, suppliers] = await Promise.all([
    getTenderById(ctx, tenderId),
    listDirectCosts(ctx, tenderId),
    listCostCategories(ctx),
    listTenderItems(ctx, tenderId),
    hasPermission(ctx, "supplier.read")
      ? listSuppliers(ctx, { pageSize: 200 })
      : Promise.resolve(null),
  ]);
  const canWrite = hasPermission(ctx, "cost.write");

  const totalConfirmed = costs
    .filter((cost) => cost.status === "CONFIRMED")
    .reduce((acc, cost) => acc.plus(effectiveCostAmount(cost)), ZERO);

  const itemOptions = items.map((item) => ({
    id: item.id,
    label: `${item.itemCode} — ${item.itemName}`,
  }));

  return (
    <div className="space-y-6">
      <Card className="p-4">
        <p className="text-xs text-slate-500">
          Tổng chi phí trực tiếp đã xác nhận (gồm VAT không khấu trừ)
        </p>
        <p className="mt-1 text-2xl font-bold">
          {formatMoney(totalConfirmed.toString())} đ
        </p>
      </Card>

      <Card className="p-6">
        <h2 className="mb-3 text-sm font-semibold text-slate-900">
          Chi phí ({costs.length})
        </h2>
        {costs.length > 0 ? (
          <div className="space-y-4">
            {costs.map((cost) => {
              const effective = effectiveCostAmount(cost);
              return (
                <div key={cost.id} className="rounded-lg border border-slate-200 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <span className="font-medium text-slate-900">
                        {cost.costNumber}
                      </span>
                      <span className="ml-2">
                        <StatusBadge status={cost.status} />
                      </span>
                      <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">
                        {cost.costCategory.name}
                      </span>
                      <span className="ml-2 rounded bg-blue-50 px-1.5 py-0.5 text-[11px] text-blue-700">
                        {METHOD_LABELS[cost.allocationMethod]}
                      </span>
                      <p className="mt-1 text-sm text-slate-600">
                        {cost.description}
                      </p>
                      <p className="text-xs text-slate-400">
                        {formatDate(cost.costDate)}
                        {cost.supplier ? ` — ${cost.supplier.name}` : ""}
                        {cost.tenderLot ? ` — Lô ${cost.tenderLot.code}` : ""}
                        {cost.tenderItem ? ` — ${cost.tenderItem.itemCode}` : ""}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-lg font-bold">
                        {formatMoney(effective.toString())} đ
                      </p>
                      <p className="text-[11px] text-slate-400">
                        chưa VAT {formatMoney(cost.amount.toString())}
                        {d(cost.vatAmount).greaterThan(0)
                          ? ` + VAT ${formatMoney(cost.vatAmount.toString())}${cost.vatDeductible ? " (khấu trừ, không tính)" : " (không khấu trừ, tính vào)"}`
                          : ""}
                      </p>
                    </div>
                  </div>

                  {cost.allocations.length > 0 ? (
                    <table className="mt-3 w-full text-sm">
                      <thead>
                        <tr className="border-b border-slate-100 text-left text-xs uppercase text-slate-400">
                          <th className="py-1 pr-3">Phân bổ vào dòng</th>
                          <th className="py-1 pr-3 text-right">Số tiền</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-50">
                        {cost.allocations.map((allocation) => (
                          <tr key={allocation.id}>
                            <td className="py-1 pr-3 text-xs">
                              {allocation.tenderItem.itemCode}
                            </td>
                            <td className="py-1 pr-3 text-right">
                              {formatMoney(allocation.amount.toString())}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : cost.status === "DRAFT" &&
                    cost.allocationMethod !== "MANUAL" ? (
                    <p className="mt-2 text-xs text-slate-400">
                      Phân bổ sẽ được tính tự động khi xác nhận
                    </p>
                  ) : null}

                  {canWrite &&
                  cost.status === "DRAFT" &&
                  cost.allocationMethod === "MANUAL" ? (
                    <div className="mt-3">
                      <AllocationEditor
                        action={setManualAllocationsAction.bind(
                          null,
                          tenderId,
                          cost.id,
                        )}
                        options={itemOptions}
                        existing={cost.allocations.map((allocation) => ({
                          invoiceId: allocation.tenderItemId,
                          amount: allocation.amount.toString(),
                        }))}
                        totalHint={`${formatMoney(effective.toString())} (chi phí hiệu dụng)`}
                      />
                    </div>
                  ) : null}

                  {canWrite && cost.status === "DRAFT" ? (
                    <div className="mt-3 flex justify-end">
                      <ConfirmButton
                        label="Xác nhận chi phí"
                        action={confirmDirectCostAction.bind(
                          null,
                          tenderId,
                          cost.id,
                        )}
                      />
                    </div>
                  ) : null}
                  {canWrite && cost.status !== "CANCELLED" ? (
                    <div className="mt-3 border-t border-slate-100 pt-3">
                      <CancelForm
                        label="Hủy chi phí"
                        action={cancelDirectCostAction.bind(
                          null,
                          tenderId,
                          cost.id,
                        )}
                      />
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : (
          <EmptyState message="Chưa ghi nhận chi phí nào" />
        )}
      </Card>

      {canWrite ? (
        <Card className="p-6">
          <DirectCostForm
            action={createDirectCostAction.bind(null, tenderId)}
            categories={categories.map((category) => ({
              id: category.id,
              label: `${category.code} — ${category.name}`,
            }))}
            suppliers={
              suppliers?.suppliers.map((supplier) => ({
                id: supplier.id,
                label: supplier.name,
              })) ?? []
            }
            lots={tender.lots.map((lot) => ({
              id: lot.id,
              label: `${lot.code} — ${lot.name}`,
            }))}
            items={itemOptions}
          />
          <div className="mt-4 border-t border-dashed border-slate-200 pt-4">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Thêm loại chi phí mới
            </p>
            <CostCategoryForm
              action={createCostCategoryAction.bind(null, tenderId)}
            />
          </div>
        </Card>
      ) : null}
    </div>
  );
}
