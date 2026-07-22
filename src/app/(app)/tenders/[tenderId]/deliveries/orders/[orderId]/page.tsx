import type { Metadata } from "next";
import { requirePermission } from "@/modules/auth/session";
import { hasPermission } from "@/modules/permissions/service";
import { getDeliveryOrderById } from "@/modules/deliveries/service";
import {
  onHand,
  quantitySummaryByTenderItem,
} from "@/modules/inventory/stock";
import { listTenderItems } from "@/modules/tenders/service";
import {
  addDeliveryItemAction,
  cancelDeliveryOrderAction,
  confirmDeliveryOrderAction,
  deleteDeliveryItemAction,
} from "@/modules/deliveries/actions";
import { parseSerials } from "@/modules/inventory/serial-payload";
import { formatDate, formatQty } from "@/lib/format";
import { Card, PageHeader, StatusBadge, Td, Th } from "@/components/ui";
import {
  CancelForm,
  ConfirmButton,
} from "@/app/(app)/tenders/[tenderId]/contracts/[contractId]/contract-actions";
import { QuantitySerialItemForm } from "../../delivery-forms";

export const metadata: Metadata = { title: "Phiếu giao hàng" };
export const dynamic = "force-dynamic";

export default async function DeliveryOrderDetailPage({
  params,
}: {
  params: Promise<{ tenderId: string; orderId: string }>;
}) {
  const ctx = await requirePermission("delivery.read");
  const { tenderId, orderId } = await params;

  const [order, items, summaryMap] = await Promise.all([
    getDeliveryOrderById(ctx, orderId),
    listTenderItems(ctx, tenderId),
    quantitySummaryByTenderItem(ctx.organizationId, tenderId),
  ]);
  const canWrite = hasPermission(ctx, "delivery.write");
  const canConfirm = hasPermission(ctx, "delivery.confirm");

  const itemOptions = items.map((item) => {
    const summary = summaryMap.get(item.id);
    const available = summary ? onHand(summary) : null;
    return {
      id: item.id,
      label: `${item.itemCode} — ${item.itemName}${available ? ` (đang giữ ${available.toString()})` : " (đang giữ 0)"}`,
    };
  });

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader
        title={`Phiếu giao ${order.deliveryNumber}`}
        subtitle={
          <span className="flex items-center gap-2">
            <StatusBadge status={order.status} />
            <span>
              Ngày giao: {formatDate(order.deliveryDate)}
              {order.receiverName ? ` — Người nhận: ${order.receiverName}` : ""}
              {order.deliveryPlan
                ? ` — Đợt: ${order.deliveryPlan.planNumber}`
                : ""}
            </span>
          </span>
        }
        actions={
          canConfirm && order.status === "DRAFT" ? (
            <ConfirmButton
              label="Xác nhận giao hàng"
              action={confirmDeliveryOrderAction.bind(null, tenderId, order.id)}
            />
          ) : undefined
        }
      />

      <Card className="p-6">
        <h2 className="mb-3 text-sm font-semibold text-slate-900">
          Dòng giao ({order.items.length})
        </h2>
        {order.items.length > 0 ? (
          <table className="mb-4 w-full">
            <thead className="border-b border-slate-200">
              <tr>
                <Th>Hàng hóa</Th>
                <Th className="text-right">Số lượng</Th>
                <Th>Serial</Th>
                {canWrite && order.status === "DRAFT" ? <Th /> : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {order.items.map((item) => {
                const serials = parseSerials(item.notes);
                return (
                  <tr key={item.id} className="align-top">
                    <Td>
                      <span className="font-medium">{item.tenderItem.itemCode}</span>
                      <span className="block text-xs text-slate-500">
                        {item.tenderItem.itemName}
                      </span>
                    </Td>
                    <Td className="text-right">
                      {formatQty(item.quantity.toString())} {item.tenderItem.unit}
                    </Td>
                    <Td>
                      {serials.length > 0 ? (
                        <details className="text-xs">
                          <summary className="cursor-pointer text-blue-600">
                            {serials.length} serial
                          </summary>
                          <ul className="mt-1 space-y-0.5 text-slate-600">
                            {serials.map((serial) => (
                              <li key={serial}>
                                <code>{serial}</code>
                              </li>
                            ))}
                          </ul>
                        </details>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </Td>
                    {canWrite && order.status === "DRAFT" ? (
                      <Td>
                        <form
                          action={async () => {
                            "use server";
                            await deleteDeliveryItemAction(
                              tenderId,
                              order.id,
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
          <p className="mb-4 text-sm text-slate-400">Chưa có dòng giao nào</p>
        )}

        {canWrite && order.status === "DRAFT" ? (
          <QuantitySerialItemForm
            action={addDeliveryItemAction.bind(null, tenderId, order.id)}
            itemOptions={itemOptions}
            quantityLabel="Số lượng giao"
            submitLabel="Thêm dòng giao"
          />
        ) : null}
      </Card>

      {canConfirm && order.status !== "CANCELLED" ? (
        <Card className="p-6">
          <h2 className="mb-2 text-sm font-semibold text-red-700">
            Hủy phiếu giao
          </h2>
          <p className="mb-3 text-xs text-slate-500">
            Hủy sẽ đảo chuyển động giao hàng (đánh dấu CANCELLED) và trả serial
            về trạng thái đang giữ. Không hủy được nếu hàng đã có trả
            lại/thu hồi liên quan.
          </p>
          <CancelForm
            label="Hủy phiếu giao"
            action={cancelDeliveryOrderAction.bind(null, tenderId, order.id)}
          />
        </Card>
      ) : null}
    </div>
  );
}
