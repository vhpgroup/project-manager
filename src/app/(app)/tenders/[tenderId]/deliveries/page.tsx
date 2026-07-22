import type { Metadata } from "next";
import Link from "next/link";
import { requirePermission } from "@/modules/auth/session";
import { hasPermission } from "@/modules/permissions/service";
import {
  listDeliveryOrders,
  listDeliveryPlans,
} from "@/modules/deliveries/service";
import { listCustomerReturns } from "@/modules/deliveries/customer-return-service";
import {
  createCustomerReturnAction,
  createDeliveryOrderAction,
  createDeliveryPlanAction,
  deleteDeliveryPlanAction,
} from "@/modules/deliveries/actions";
import { formatDate, formatQty } from "@/lib/format";
import { Card, EmptyState, StatusBadge, Td, Th } from "@/components/ui";
import {
  CustomerReturnForm,
  DeliveryOrderForm,
  DeliveryPlanForm,
} from "./delivery-forms";

export const metadata: Metadata = { title: "Giao hàng" };
export const dynamic = "force-dynamic";

export default async function DeliveriesPage({
  params,
}: {
  params: Promise<{ tenderId: string }>;
}) {
  const ctx = await requirePermission("delivery.read");
  const { tenderId } = await params;

  const [plans, orders, returns] = await Promise.all([
    listDeliveryPlans(ctx, tenderId),
    listDeliveryOrders(ctx, tenderId),
    listCustomerReturns(ctx, tenderId),
  ]);
  const canWrite = hasPermission(ctx, "delivery.write");

  return (
    <div className="space-y-6">
      <Card className="p-6">
        <h2 className="mb-1 text-sm font-semibold text-slate-900">
          Kế hoạch giao ({plans.length})
        </h2>
        {plans.length > 0 ? (
          <ul className="mb-4 space-y-1">
            {plans.map((plan) => (
              <li
                key={plan.id}
                className="flex items-center justify-between rounded-md bg-slate-50 px-3 py-2 text-sm"
              >
                <span>
                  <span className="font-medium">{plan.planNumber}</span>
                  {plan.name ? (
                    <span className="text-slate-500"> — {plan.name}</span>
                  ) : null}
                  <span className="ml-2 text-xs text-slate-400">
                    Dự kiến: {formatDate(plan.plannedDate)} —{" "}
                    {plan._count.deliveryOrders} phiếu giao
                  </span>
                </span>
                {canWrite && plan._count.deliveryOrders === 0 ? (
                  <form
                    action={async () => {
                      "use server";
                      await deleteDeliveryPlanAction(tenderId, plan.id);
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
          <p className="mb-4 text-sm text-slate-400">Chưa có kế hoạch giao</p>
        )}
        {canWrite ? (
          <div className="rounded-lg border border-dashed border-slate-300 p-4">
            <DeliveryPlanForm
              action={createDeliveryPlanAction.bind(null, tenderId)}
            />
          </div>
        ) : null}
      </Card>

      <Card className="p-6">
        <h2 className="mb-3 text-sm font-semibold text-slate-900">
          Phiếu giao hàng ({orders.length})
        </h2>
        {orders.length > 0 ? (
          <table className="mb-4 w-full">
            <thead className="border-b border-slate-200">
              <tr>
                <Th>Số phiếu</Th>
                <Th>Ngày giao</Th>
                <Th>Đợt</Th>
                <Th className="text-right">Số dòng</Th>
                <Th className="text-right">Tổng SL</Th>
                <Th>Trạng thái</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {orders.map((order) => {
                const totalQty = order.items.reduce(
                  (acc, item) => acc + Number(item.quantity),
                  0,
                );
                return (
                  <tr key={order.id} className="hover:bg-slate-50">
                    <Td>
                      <Link
                        href={`/tenders/${tenderId}/deliveries/orders/${order.id}`}
                        className="font-medium text-blue-600 hover:underline"
                      >
                        {order.deliveryNumber}
                      </Link>
                    </Td>
                    <Td>{formatDate(order.deliveryDate)}</Td>
                    <Td className="text-xs">
                      {order.deliveryPlan?.planNumber ?? "—"}
                    </Td>
                    <Td className="text-right">{order.items.length}</Td>
                    <Td className="text-right">{formatQty(totalQty)}</Td>
                    <Td>
                      <StatusBadge status={order.status} />
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <EmptyState message="Chưa có phiếu giao nào" />
        )}
        {canWrite ? (
          <div className="rounded-lg border border-dashed border-slate-300 p-4">
            <DeliveryOrderForm
              action={createDeliveryOrderAction.bind(null, tenderId)}
              plans={plans.map((plan) => ({
                id: plan.id,
                label: `${plan.planNumber}${plan.name ? ` — ${plan.name}` : ""}`,
              }))}
            />
          </div>
        ) : null}
      </Card>

      <Card className="p-6">
        <h2 className="mb-3 text-sm font-semibold text-slate-900">
          Trả lại / thu hồi ({returns.length})
        </h2>
        {returns.length > 0 ? (
          <table className="mb-4 w-full">
            <thead className="border-b border-slate-200">
              <tr>
                <Th>Số phiếu</Th>
                <Th>Loại</Th>
                <Th>Ngày</Th>
                <Th className="text-right">Số dòng</Th>
                <Th>Trạng thái</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {returns.map((customerReturn) => (
                <tr key={customerReturn.id} className="hover:bg-slate-50">
                  <Td>
                    <Link
                      href={`/tenders/${tenderId}/deliveries/returns/${customerReturn.id}`}
                      className="font-medium text-blue-600 hover:underline"
                    >
                      {customerReturn.returnNumber}
                    </Link>
                  </Td>
                  <Td>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                        customerReturn.returnType === "RECALL"
                          ? "bg-orange-50 text-orange-700"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {customerReturn.returnType === "RECALL"
                        ? "Thu hồi"
                        : "Khách trả lại"}
                    </span>
                  </Td>
                  <Td>{formatDate(customerReturn.returnDate)}</Td>
                  <Td className="text-right">{customerReturn.items.length}</Td>
                  <Td>
                    <StatusBadge status={customerReturn.status} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="mb-4 text-sm text-slate-400">
            Chưa có phiếu trả lại/thu hồi
          </p>
        )}
        {canWrite ? (
          <div className="rounded-lg border border-dashed border-slate-300 p-4">
            <CustomerReturnForm
              action={createCustomerReturnAction.bind(null, tenderId)}
            />
          </div>
        ) : null}
      </Card>
    </div>
  );
}
