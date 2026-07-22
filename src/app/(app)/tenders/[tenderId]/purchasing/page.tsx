import type { Metadata } from "next";
import Link from "next/link";
import { requirePermission } from "@/modules/auth/session";
import { hasPermission } from "@/modules/permissions/service";
import { listPlans } from "@/modules/purchasing/plan-service";
import { listOrdersForTender } from "@/modules/purchasing/order-service";
import { listTenderItems } from "@/modules/tenders/service";
import { listSuppliers } from "@/modules/suppliers/service";
import {
  cancelPlanAction,
  confirmPlanAction,
  createPlanAction,
  deletePlanItemAction,
} from "@/modules/purchasing/actions";
import { d } from "@/lib/decimal";
import { formatMoney, formatQty } from "@/lib/format";
import { Card, StatusBadge, Td, Th } from "@/components/ui";
import {
  CancelForm,
  ConfirmButton,
} from "@/app/(app)/tenders/[tenderId]/contracts/[contractId]/contract-actions";
import { NewPlanForm, PlanItemForm } from "./plan-forms";

export const metadata: Metadata = { title: "Mua hàng của gói thầu" };
export const dynamic = "force-dynamic";

export default async function TenderPurchasingPage({
  params,
}: {
  params: Promise<{ tenderId: string }>;
}) {
  const ctx = await requirePermission("purchasing.read");
  const { tenderId } = await params;

  const [plans, allocations, items, suppliers] = await Promise.all([
    listPlans(ctx, tenderId),
    listOrdersForTender(ctx, tenderId),
    listTenderItems(ctx, tenderId),
    hasPermission(ctx, "supplier.read")
      ? listSuppliers(ctx, { pageSize: 200 })
      : Promise.resolve(null),
  ]);
  const canWrite = hasPermission(ctx, "purchasing.write");
  const canConfirm = hasPermission(ctx, "purchasing.confirm");

  const itemOptions = items.map((item) => ({
    id: item.id,
    label: `${item.itemCode} — ${item.itemName}`,
  }));
  const supplierOptions =
    suppliers?.suppliers.map((supplier) => ({
      id: supplier.id,
      label: supplier.name,
    })) ?? [];

  return (
    <div className="space-y-6">
      <Card className="p-6">
        <h2 className="mb-1 text-sm font-semibold text-slate-900">
          Kế hoạch mua ({plans.length})
        </h2>
        <p className="mb-4 text-xs text-slate-500">
          Giá vốn kế hoạch của từng dòng thầu tính từ các kế hoạch đã xác nhận.
        </p>

        <div className="space-y-4">
          {plans.map((plan) => (
            <div key={plan.id} className="rounded-lg border border-slate-200 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-medium text-slate-900">
                    {plan.planNumber}
                  </span>
                  {plan.name ? (
                    <span className="ml-2 text-sm text-slate-500">{plan.name}</span>
                  ) : null}
                  <span className="ml-2">
                    <StatusBadge status={plan.status} />
                  </span>
                </div>
                {canConfirm && plan.status === "DRAFT" ? (
                  <ConfirmButton
                    label="Xác nhận kế hoạch"
                    action={confirmPlanAction.bind(null, tenderId, plan.id)}
                  />
                ) : null}
              </div>

              {plan.items.length > 0 ? (
                <table className="mt-3 w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 text-left text-xs uppercase text-slate-400">
                      <th className="py-1 pr-3">Dòng thầu</th>
                      <th className="py-1 pr-3">NCC dự kiến</th>
                      <th className="py-1 pr-3 text-right">SL</th>
                      <th className="py-1 pr-3 text-right">Đơn giá KH</th>
                      <th className="py-1 pr-3 text-right">Thành tiền</th>
                      {canWrite && plan.status === "DRAFT" ? <th /> : null}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {plan.items.map((item) => (
                      <tr key={item.id}>
                        <td className="py-1.5 pr-3 text-xs">
                          {item.tenderItem.itemCode} — {item.tenderItem.itemName}
                        </td>
                        <td className="py-1.5 pr-3 text-xs">
                          {item.supplier?.name ?? "—"}
                        </td>
                        <td className="py-1.5 pr-3 text-right">
                          {formatQty(item.plannedQuantity.toString())}
                        </td>
                        <td className="py-1.5 pr-3 text-right">
                          {formatMoney(item.plannedUnitPriceExcludingTax.toString())}
                        </td>
                        <td className="py-1.5 pr-3 text-right font-medium">
                          {formatMoney(
                            d(item.plannedQuantity)
                              .times(d(item.plannedUnitPriceExcludingTax))
                              .toString(),
                          )}
                        </td>
                        {canWrite && plan.status === "DRAFT" ? (
                          <td className="py-1.5">
                            <form
                              action={async () => {
                                "use server";
                                await deletePlanItemAction(tenderId, item.id);
                              }}
                            >
                              <button className="text-xs text-red-500 hover:underline">
                                Xóa
                              </button>
                            </form>
                          </td>
                        ) : null}
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="mt-2 text-xs text-slate-400">Chưa có dòng nào</p>
              )}

              {canWrite && plan.status === "DRAFT" ? (
                <div className="mt-3 border-t border-dashed border-slate-200 pt-3">
                  <PlanItemForm
                    action={createPlanItemBound(tenderId, plan.id)}
                    items={itemOptions}
                    suppliers={supplierOptions}
                  />
                </div>
              ) : null}

              {canConfirm && plan.status !== "CANCELLED" ? (
                <div className="mt-3 border-t border-slate-100 pt-3">
                  <CancelForm
                    label="Hủy kế hoạch"
                    action={cancelPlanAction.bind(null, tenderId, plan.id)}
                  />
                </div>
              ) : null}
            </div>
          ))}
        </div>

        {canWrite ? (
          <div className="mt-4 rounded-lg border border-dashed border-slate-300 p-4">
            <NewPlanForm action={createPlanAction.bind(null, tenderId)} />
          </div>
        ) : null}
      </Card>

      <Card className="p-6">
        <h2 className="mb-3 text-sm font-semibold text-slate-900">
          Đơn mua liên quan ({allocations.length} phân bổ)
        </h2>
        {allocations.length > 0 ? (
          <table className="w-full">
            <thead className="border-b border-slate-200">
              <tr>
                <Th>Đơn mua</Th>
                <Th>NCC</Th>
                <Th>Dòng thầu</Th>
                <Th className="text-right">SL phân bổ</Th>
                <Th className="text-right">Đơn giá mua</Th>
                <Th>Trạng thái</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {allocations.map((allocation) => (
                <tr key={allocation.id}>
                  <Td>
                    <Link
                      href={`/purchasing/${allocation.purchaseOrderItem.purchaseOrder.id}`}
                      className="font-medium text-blue-600 hover:underline"
                    >
                      {allocation.purchaseOrderItem.purchaseOrder.orderNumber}
                    </Link>
                  </Td>
                  <Td className="text-xs">
                    {allocation.purchaseOrderItem.purchaseOrder.supplier.name}
                  </Td>
                  <Td className="text-xs">
                    {allocation.tenderItem.itemCode} —{" "}
                    {allocation.tenderItem.itemName}
                  </Td>
                  <Td className="text-right">
                    {formatQty(allocation.quantity.toString())}
                  </Td>
                  <Td className="text-right">
                    {formatMoney(
                      allocation.purchaseOrderItem.unitPriceExcludingTax.toString(),
                    )}
                  </Td>
                  <Td>
                    <StatusBadge
                      status={allocation.purchaseOrderItem.purchaseOrder.status}
                    />
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-sm text-slate-400">
            Chưa có đơn mua nào phân bổ vào gói thầu này.{" "}
            <Link href="/purchasing/new" className="text-blue-600 hover:underline">
              Tạo đơn mua →
            </Link>
          </p>
        )}
      </Card>
    </div>
  );
}

// Bound action helpers (server components can't inline-bind inside props of
// client components with extra args cleanly).
function createPlanItemBound(tenderId: string, planId: string) {
  return async (
    prev: import("@/lib/action-state").ActionState | undefined,
    formData: FormData,
  ) => {
    "use server";
    const { addPlanItemAction } = await import("@/modules/purchasing/actions");
    return addPlanItemAction(tenderId, planId, prev, formData);
  };
}
