import type { Metadata } from "next";
import { requirePermission } from "@/modules/auth/session";
import { hasPermission } from "@/modules/permissions/service";
import { getCustomerReturnById } from "@/modules/deliveries/customer-return-service";
import {
  netDelivered,
  quantitySummaryByTenderItem,
} from "@/modules/inventory/stock";
import { listTenderItems } from "@/modules/tenders/service";
import {
  addCustomerReturnItemAction,
  cancelCustomerReturnAction,
  confirmCustomerReturnAction,
} from "@/modules/deliveries/actions";
import { parseSerials } from "@/modules/inventory/serial-payload";
import { formatDate, formatQty } from "@/lib/format";
import { Card, PageHeader, StatusBadge, Td, Th } from "@/components/ui";
import {
  CancelForm,
  ConfirmButton,
} from "@/app/(app)/tenders/[tenderId]/contracts/[contractId]/contract-actions";
import { QuantitySerialItemForm } from "../../delivery-forms";

export const metadata: Metadata = { title: "Phiếu trả lại / thu hồi" };
export const dynamic = "force-dynamic";

export default async function CustomerReturnDetailPage({
  params,
}: {
  params: Promise<{ tenderId: string; returnId: string }>;
}) {
  const ctx = await requirePermission("delivery.read");
  const { tenderId, returnId } = await params;

  const [customerReturn, items, summaryMap] = await Promise.all([
    getCustomerReturnById(ctx, returnId),
    listTenderItems(ctx, tenderId),
    quantitySummaryByTenderItem(ctx.organizationId, tenderId),
  ]);
  const canWrite = hasPermission(ctx, "delivery.write");
  const canConfirm = hasPermission(ctx, "delivery.confirm");

  const typeLabel =
    customerReturn.returnType === "RECALL" ? "Thu hồi" : "Khách trả lại";

  const itemOptions = items
    .map((item) => {
      const summary = summaryMap.get(item.id);
      const delivered = summary ? netDelivered(summary) : null;
      return {
        id: item.id,
        label: `${item.itemCode} — ${item.itemName}${delivered ? ` (đã giao ròng ${delivered.toString()})` : " (đã giao 0)"}`,
      };
    });

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader
        title={`${typeLabel} ${customerReturn.returnNumber}`}
        subtitle={
          <span className="flex items-center gap-2">
            <StatusBadge status={customerReturn.status} />
            <span>Ngày: {formatDate(customerReturn.returnDate)}</span>
          </span>
        }
        actions={
          canConfirm && customerReturn.status === "DRAFT" ? (
            <ConfirmButton
              label={`Xác nhận ${typeLabel.toLowerCase()}`}
              action={confirmCustomerReturnAction.bind(
                null,
                tenderId,
                customerReturn.id,
              )}
            />
          ) : undefined
        }
      />

      {customerReturn.reason ? (
        <Card className="p-4">
          <p className="text-sm text-slate-600">
            <span className="font-medium">Lý do:</span> {customerReturn.reason}
          </p>
        </Card>
      ) : null}

      <Card className="p-6">
        <h2 className="mb-3 text-sm font-semibold text-slate-900">
          Dòng hàng ({customerReturn.items.length})
        </h2>
        {customerReturn.items.length > 0 ? (
          <table className="mb-4 w-full">
            <thead className="border-b border-slate-200">
              <tr>
                <Th>Hàng hóa</Th>
                <Th className="text-right">Số lượng</Th>
                <Th>Serial</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {customerReturn.items.map((item) => {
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
                    <Td className="text-xs">
                      {serials.length > 0 ? serials.join(", ") : "—"}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <p className="mb-4 text-sm text-slate-400">Chưa có dòng nào</p>
        )}

        {canWrite && customerReturn.status === "DRAFT" ? (
          <QuantitySerialItemForm
            action={addCustomerReturnItemAction.bind(
              null,
              tenderId,
              customerReturn.id,
            )}
            itemOptions={itemOptions}
            quantityLabel="Số lượng"
            submitLabel="Thêm dòng"
          />
        ) : null}
      </Card>

      {canConfirm && customerReturn.status !== "CANCELLED" ? (
        <Card className="p-6">
          <h2 className="mb-2 text-sm font-semibold text-red-700">Hủy phiếu</h2>
          <CancelForm
            label="Hủy phiếu"
            action={cancelCustomerReturnAction.bind(
              null,
              tenderId,
              customerReturn.id,
            )}
          />
        </Card>
      ) : null}
    </div>
  );
}
