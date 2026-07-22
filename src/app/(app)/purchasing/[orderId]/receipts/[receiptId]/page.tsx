import type { Metadata } from "next";
import Link from "next/link";
import { requirePermission } from "@/modules/auth/session";
import { hasPermission } from "@/modules/permissions/service";
import { getOrderById } from "@/modules/purchasing/order-service";
import { getReceiptById } from "@/modules/inventory/receipt-service";
import { receivedByAllocationPair } from "@/modules/inventory/stock";
import {
  addReceiptItemAction,
  cancelReceiptAction,
  confirmReceiptAction,
  deleteReceiptItemAction,
} from "@/modules/inventory/actions";
import { d, ZERO } from "@/lib/decimal";
import { formatDate, formatQty } from "@/lib/format";
import { Card, PageHeader, StatusBadge, Td, Th } from "@/components/ui";
import {
  CancelForm,
  ConfirmButton,
} from "@/app/(app)/tenders/[tenderId]/contracts/[contractId]/contract-actions";
import { ReceiptItemForm } from "../../receipt-form";

export const metadata: Metadata = { title: "Phiếu nhận hàng" };
export const dynamic = "force-dynamic";

export default async function ReceiptDetailPage({
  params,
}: {
  params: Promise<{ orderId: string; receiptId: string }>;
}) {
  const ctx = await requirePermission("inventory.read");
  const { orderId, receiptId } = await params;

  const [order, receipt, receivedPairs] = await Promise.all([
    getOrderById(ctx, orderId),
    getReceiptById(ctx, receiptId),
    receivedByAllocationPair(ctx.organizationId, orderId),
  ]);

  const canWrite = hasPermission(ctx, "inventory.write");
  const canConfirm = hasPermission(ctx, "inventory.confirm");

  // Options: every allocation pair of this PO with remaining quantity hint.
  const pairOptions = order.items.flatMap((item) =>
    item.allocations.map((allocation) => {
      const key = `${item.id}:${allocation.tenderItemId}`;
      const received = receivedPairs.get(key) ?? ZERO;
      const remaining = d(allocation.quantity).minus(received);
      return {
        key,
        label: `${item.itemName} → [${allocation.tenderItem.tender.code}] ${allocation.tenderItem.itemCode} (còn ${remaining.toString()}/${allocation.quantity.toString()})`,
        serialRequired: false,
      };
    }),
  );

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader
        title={`Phiếu nhận ${receipt.receiptNumber}`}
        subtitle={
          <span className="flex items-center gap-2">
            <StatusBadge status={receipt.status} />
            <span>
              Đơn mua:{" "}
              <Link
                href={`/purchasing/${order.id}`}
                className="text-blue-600 hover:underline"
              >
                {order.orderNumber}
              </Link>{" "}
              — NCC: {receipt.purchaseOrder.supplier.name} — Ngày nhận:{" "}
              {formatDate(receipt.receiptDate)}
            </span>
          </span>
        }
        actions={
          canConfirm && receipt.status === "DRAFT" ? (
            <ConfirmButton
              label="Xác nhận nhận hàng"
              action={confirmReceiptAction.bind(null, order.id, receipt.id)}
            />
          ) : undefined
        }
      />

      <Card className="p-6">
        <h2 className="mb-3 text-sm font-semibold text-slate-900">
          Dòng nhận ({receipt.items.length})
        </h2>
        {receipt.items.length > 0 ? (
          <table className="mb-4 w-full">
            <thead className="border-b border-slate-200">
              <tr>
                <Th>Dòng thầu</Th>
                <Th>Dòng mua</Th>
                <Th className="text-right">Số lượng</Th>
                <Th>Serial</Th>
                {canWrite && receipt.status === "DRAFT" ? <Th /> : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {receipt.items.map((item) => (
                <tr key={item.id} className="align-top">
                  <Td>
                    <span className="font-medium">
                      {item.tenderItem.itemCode}
                    </span>
                    <span className="block text-xs text-slate-500">
                      {item.tenderItem.itemName}
                    </span>
                  </Td>
                  <Td className="text-xs">{item.purchaseOrderItem.itemName}</Td>
                  <Td className="text-right">
                    {formatQty(item.quantity.toString())} {item.tenderItem.unit}
                  </Td>
                  <Td>
                    {item.serialNumbers.length > 0 ? (
                      <details className="text-xs">
                        <summary className="cursor-pointer text-blue-600">
                          {item.serialNumbers.length} serial
                        </summary>
                        <ul className="mt-1 space-y-0.5 text-slate-600">
                          {item.serialNumbers.map((serial) => (
                            <li key={serial.id}>
                              <code>{serial.serial}</code>{" "}
                              <span className="text-slate-400">
                                ({serial.status})
                              </span>
                            </li>
                          ))}
                        </ul>
                      </details>
                    ) : (
                      <span className="text-xs text-slate-400">—</span>
                    )}
                  </Td>
                  {canWrite && receipt.status === "DRAFT" ? (
                    <Td>
                      <form
                        action={async () => {
                          "use server";
                          await deleteReceiptItemAction(
                            order.id,
                            receipt.id,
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
              ))}
            </tbody>
          </table>
        ) : (
          <p className="mb-4 text-sm text-slate-400">Chưa có dòng nhận nào</p>
        )}

        {canWrite && receipt.status === "DRAFT" ? (
          <ReceiptItemForm
            action={addReceiptItemAction.bind(null, order.id, receipt.id)}
            pairOptions={pairOptions}
          />
        ) : null}
      </Card>

      {canConfirm && receipt.status !== "CANCELLED" ? (
        <Card className="p-6">
          <h2 className="mb-2 text-sm font-semibold text-red-700">
            Hủy phiếu nhận
          </h2>
          <p className="mb-3 text-xs text-slate-500">
            Hủy sẽ đảo các chuyển động hàng hóa của phiếu (đánh dấu CANCELLED,
            không xóa). Không hủy được nếu serial đã phát sinh nghiệp vụ khác.
          </p>
          <CancelForm
            label="Hủy phiếu nhận"
            action={cancelReceiptAction.bind(null, order.id, receipt.id)}
          />
        </Card>
      ) : null}
    </div>
  );
}
