import type { Metadata } from "next";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/modules/auth/session";
import { hasPermission } from "@/modules/permissions/service";
import { getOrderById } from "@/modules/purchasing/order-service";
import { receivedByAllocationPair } from "@/modules/inventory/stock";
import {
  addOrderItemAction,
  cancelOrderAction,
  confirmOrderAction,
  deleteOrderItemAction,
  setAllocationsAction,
} from "@/modules/purchasing/actions";
import { createReceiptAction } from "@/modules/inventory/actions";
import { d, sumDecimals, ZERO } from "@/lib/decimal";
import { formatDate, formatMoney, formatQty } from "@/lib/format";
import { Card, PageHeader, StatusBadge, Td, Th } from "@/components/ui";
import {
  CancelForm,
  ConfirmButton,
} from "@/app/(app)/tenders/[tenderId]/contracts/[contractId]/contract-actions";
import { AllocationEditor, OrderItemForm } from "./order-detail-forms";
import { NewReceiptForm } from "./receipt-form";

export const metadata: Metadata = { title: "Chi tiết đơn mua" };
export const dynamic = "force-dynamic";

export default async function OrderDetailPage({
  params,
}: {
  params: Promise<{ orderId: string }>;
}) {
  const ctx = await requirePermission("purchasing.read");
  const { orderId } = await params;
  const order = await getOrderById(ctx, orderId);
  const canWrite = hasPermission(ctx, "purchasing.write");
  const canConfirm = hasPermission(ctx, "purchasing.confirm");
  const canReceive = hasPermission(ctx, "inventory.write");

  // Tender item options for the allocation editor (draft orders only).
  const tenderItemOptions =
    canWrite && order.status === "DRAFT"
      ? (
          await prisma.tenderItem.findMany({
            where: {
              organizationId: ctx.organizationId,
              tender: { status: "ACTIVE" },
            },
            select: {
              id: true,
              itemCode: true,
              itemName: true,
              tender: { select: { code: true } },
            },
            orderBy: [{ tenderId: "asc" }, { sortOrder: "asc" }],
            take: 500,
          })
        ).map((item) => ({
          id: item.id,
          label: `[${item.tender.code}] ${item.itemCode} — ${item.itemName}`,
        }))
      : [];

  const receivedPairs =
    order.status === "CONFIRMED"
      ? await receivedByAllocationPair(ctx.organizationId, order.id)
      : new Map<string, ReturnType<typeof d>>();

  const totals = order.items.reduce(
    (acc, item) => {
      const excl = d(item.quantity).times(d(item.unitPriceExcludingTax));
      return {
        excl: acc.excl.plus(excl),
        tax: acc.tax.plus(d(item.taxAmount)),
      };
    },
    { excl: ZERO, tax: ZERO },
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Đơn mua ${order.orderNumber}`}
        subtitle={
          <span className="flex items-center gap-2">
            <StatusBadge status={order.status} />
            <span>
              NCC:{" "}
              <Link
                href={`/suppliers/${order.supplier.id}`}
                className="text-blue-600 hover:underline"
              >
                {order.supplier.name}
              </Link>{" "}
              — Ngày đặt: {formatDate(order.orderDate)}
            </span>
          </span>
        }
        actions={
          canConfirm && order.status === "DRAFT" ? (
            <ConfirmButton
              label="Xác nhận đơn mua"
              action={confirmOrderAction.bind(null, order.id)}
            />
          ) : undefined
        }
      />

      <div className="grid grid-cols-3 gap-4">
        <Card className="p-4">
          <p className="text-xs text-slate-500">Giá trị chưa VAT</p>
          <p className="mt-1 text-xl font-bold">{formatMoney(totals.excl.toString())}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500">Tiền VAT</p>
          <p className="mt-1 text-xl font-bold">{formatMoney(totals.tax.toString())}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500">Giá trị có VAT</p>
          <p className="mt-1 text-xl font-bold">
            {formatMoney(totals.excl.plus(totals.tax).toString())}
          </p>
        </Card>
      </div>

      <Card className="p-6">
        <h2 className="mb-3 text-sm font-semibold text-slate-900">
          Dòng hàng ({order.items.length})
        </h2>
        {order.items.length > 0 ? (
          <div className="space-y-4">
            {order.items.map((item) => {
              const allocated = sumDecimals(
                item.allocations.map((allocation) => allocation.quantity),
              );
              return (
                <div key={item.id} className="rounded-lg border border-slate-200 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-medium text-slate-900">
                        {item.itemName}
                        {item.itemCode ? (
                          <span className="ml-2 text-xs text-slate-400">
                            ({item.itemCode})
                          </span>
                        ) : null}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {formatQty(item.quantity.toString())} {item.unit} ×{" "}
                        {formatMoney(item.unitPriceExcludingTax.toString())} đ (chưa
                        VAT {item.taxRate.toString()}%)
                      </p>
                    </div>
                    {canWrite && order.status === "DRAFT" ? (
                      <form
                        action={async () => {
                          "use server";
                          await deleteOrderItemAction(order.id, item.id);
                        }}
                      >
                        <button className="text-xs text-red-500 hover:underline">
                          Xóa dòng
                        </button>
                      </form>
                    ) : null}
                  </div>

                  {item.allocations.length > 0 ? (
                    <table className="mt-3 w-full text-sm">
                      <thead>
                        <tr className="border-b border-slate-100 text-left text-xs uppercase text-slate-400">
                          <th className="py-1 pr-3">Dòng thầu</th>
                          <th className="py-1 pr-3 text-right">SL phân bổ</th>
                          <th className="py-1 pr-3 text-right">Đã nhận</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-50">
                        {item.allocations.map((allocation) => {
                          const received =
                            receivedPairs.get(
                              `${item.id}:${allocation.tenderItemId}`,
                            ) ?? ZERO;
                          return (
                            <tr key={allocation.id}>
                              <td className="py-1.5 pr-3 text-xs">
                                <Link
                                  href={`/tenders/${allocation.tenderItem.tenderId}/items`}
                                  className="text-blue-600 hover:underline"
                                >
                                  [{allocation.tenderItem.tender.code}]{" "}
                                  {allocation.tenderItem.itemCode}
                                </Link>{" "}
                                — {allocation.tenderItem.itemName}
                              </td>
                              <td className="py-1.5 pr-3 text-right">
                                {formatQty(allocation.quantity.toString())}
                              </td>
                              <td className="py-1.5 pr-3 text-right text-slate-500">
                                {formatQty(received.toString())}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  ) : (
                    <p className="mt-2 text-xs text-amber-600">
                      Chưa phân bổ vào dòng thầu nào — phần chưa phân bổ không
                      tính vào giá vốn cam kết của gói thầu.
                    </p>
                  )}
                  <p className="mt-1 text-[11px] text-slate-400">
                    Đã phân bổ {formatQty(allocated.toString())}/
                    {formatQty(item.quantity.toString())}
                  </p>

                  {canWrite && order.status === "DRAFT" ? (
                    <AllocationEditor
                      action={setAllocationsAction.bind(null, order.id, item.id)}
                      existing={item.allocations.map((allocation) => ({
                        tenderItemId: allocation.tenderItemId,
                        quantity: allocation.quantity.toString(),
                      }))}
                      tenderItemOptions={tenderItemOptions}
                      lineQuantity={item.quantity.toString()}
                    />
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-sm text-slate-400">Chưa có dòng hàng</p>
        )}

        {canWrite && order.status === "DRAFT" ? (
          <div className="mt-4">
            <OrderItemForm action={addOrderItemAction.bind(null, order.id)} />
          </div>
        ) : null}
      </Card>

      <Card className="p-6">
        <h2 className="mb-3 text-sm font-semibold text-slate-900">
          Phiếu nhận hàng ({order.receipts.length})
        </h2>
        {order.receipts.length > 0 ? (
          <table className="mb-4 w-full">
            <thead className="border-b border-slate-200">
              <tr>
                <Th>Số phiếu</Th>
                <Th>Ngày nhận</Th>
                <Th className="text-right">Số dòng</Th>
                <Th>Trạng thái</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {order.receipts.map((receipt) => (
                <tr key={receipt.id}>
                  <Td>
                    <Link
                      href={`/purchasing/${order.id}/receipts/${receipt.id}`}
                      className="font-medium text-blue-600 hover:underline"
                    >
                      {receipt.receiptNumber}
                    </Link>
                  </Td>
                  <Td>{formatDate(receipt.receiptDate)}</Td>
                  <Td className="text-right">{receipt._count.items}</Td>
                  <Td>
                    <StatusBadge status={receipt.status} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="mb-4 text-sm text-slate-400">
            {order.status === "CONFIRMED"
              ? "Chưa nhận hàng lần nào"
              : "Xác nhận đơn mua trước khi nhận hàng"}
          </p>
        )}

        {canReceive && order.status === "CONFIRMED" ? (
          <NewReceiptForm action={createReceiptAction.bind(null, order.id)} />
        ) : null}
      </Card>

      {canConfirm && order.status !== "CANCELLED" ? (
        <Card className="p-6">
          <h2 className="mb-2 text-sm font-semibold text-red-700">Hủy đơn mua</h2>
          <p className="mb-3 text-xs text-slate-500">
            Chỉ hủy được khi không còn phiếu nhận đã xác nhận. Đơn hủy vẫn được
            lưu để truy vết.
          </p>
          <CancelForm
            label="Hủy đơn mua"
            action={cancelOrderAction.bind(null, order.id)}
          />
        </Card>
      ) : null}
    </div>
  );
}
