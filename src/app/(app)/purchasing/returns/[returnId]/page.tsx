import type { Metadata } from "next";
import { requirePermission } from "@/modules/auth/session";
import { hasPermission } from "@/modules/permissions/service";
import { getReturnById } from "@/modules/inventory/return-service";
import {
  netReceived,
  quantitySummaryForItem,
} from "@/modules/inventory/stock";
import { prisma } from "@/lib/db";
import {
  addReturnItemAction,
  cancelReturnAction,
  confirmReturnAction,
} from "@/modules/inventory/actions";
import { formatDate, formatQty } from "@/lib/format";
import { Card, PageHeader, StatusBadge, Td, Th } from "@/components/ui";
import {
  CancelForm,
  ConfirmButton,
} from "@/app/(app)/tenders/[tenderId]/contracts/[contractId]/contract-actions";
import { ReturnItemForm } from "./return-item-form";

export const metadata: Metadata = { title: "Chi tiết phiếu trả hàng" };
export const dynamic = "force-dynamic";

export default async function ReturnDetailPage({
  params,
}: {
  params: Promise<{ returnId: string }>;
}) {
  const ctx = await requirePermission("inventory.read");
  const { returnId } = await params;
  const supplierReturn = await getReturnById(ctx, returnId);
  const canWrite = hasPermission(ctx, "inventory.write");
  const canConfirm = hasPermission(ctx, "inventory.confirm");

  // Item options: tender items with positive net-received quantity.
  let itemOptions: { id: string; label: string }[] = [];
  if (canWrite && supplierReturn.status === "DRAFT") {
    const receipts = await prisma.itemMovement.groupBy({
      by: ["tenderItemId"],
      where: {
        organizationId: ctx.organizationId,
        status: "CONFIRMED",
        movementType: { in: ["SUPPLIER_RECEIPT", "SUPPLIER_RETURN"] },
      },
      _sum: { quantity: true },
    });
    const candidateIds = receipts.map((row) => row.tenderItemId);
    const candidates = await prisma.tenderItem.findMany({
      where: { id: { in: candidateIds } },
      select: {
        id: true,
        itemCode: true,
        itemName: true,
        tender: { select: { code: true } },
      },
    });
    const options: { id: string; label: string }[] = [];
    for (const candidate of candidates) {
      const summary = await quantitySummaryForItem(
        ctx.organizationId,
        candidate.id,
      );
      const available = netReceived(summary);
      if (available.greaterThan(0)) {
        options.push({
          id: candidate.id,
          label: `[${candidate.tender.code}] ${candidate.itemCode} — ${candidate.itemName} (đang giữ ${available.toString()})`,
        });
      }
    }
    itemOptions = options;
  }

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader
        title={`Phiếu trả ${supplierReturn.returnNumber}`}
        subtitle={
          <span className="flex items-center gap-2">
            <StatusBadge status={supplierReturn.status} />
            <span>
              NCC: {supplierReturn.supplier.name} — Ngày trả:{" "}
              {formatDate(supplierReturn.returnDate)}
            </span>
          </span>
        }
        actions={
          canConfirm && supplierReturn.status === "DRAFT" ? (
            <ConfirmButton
              label="Xác nhận trả hàng"
              action={confirmReturnAction.bind(null, supplierReturn.id)}
            />
          ) : undefined
        }
      />

      {supplierReturn.reason ? (
        <Card className="p-4">
          <p className="text-sm text-slate-600">
            <span className="font-medium">Lý do:</span> {supplierReturn.reason}
          </p>
        </Card>
      ) : null}

      <Card className="p-6">
        <h2 className="mb-3 text-sm font-semibold text-slate-900">
          Dòng trả ({supplierReturn.items.length})
        </h2>
        {supplierReturn.items.length > 0 ? (
          <table className="mb-4 w-full">
            <thead className="border-b border-slate-200">
              <tr>
                <Th>Hàng hóa</Th>
                <Th className="text-right">Số lượng trả</Th>
                <Th>Ghi chú / serial</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {supplierReturn.items.map((item) => (
                <tr key={item.id}>
                  <Td>
                    <span className="font-medium">{item.tenderItem.itemCode}</span>
                    <span className="block text-xs text-slate-500">
                      {item.tenderItem.itemName}
                    </span>
                  </Td>
                  <Td className="text-right">
                    {formatQty(item.quantity.toString())} {item.tenderItem.unit}
                  </Td>
                  <Td className="max-w-xs break-all text-xs text-slate-500">
                    {item.notes ?? "—"}
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="mb-4 text-sm text-slate-400">Chưa có dòng trả nào</p>
        )}

        {canWrite && supplierReturn.status === "DRAFT" ? (
          <ReturnItemForm
            action={addReturnItemAction.bind(null, supplierReturn.id)}
            itemOptions={itemOptions}
          />
        ) : null}
      </Card>

      {canConfirm && supplierReturn.status !== "CANCELLED" ? (
        <Card className="p-6">
          <h2 className="mb-2 text-sm font-semibold text-red-700">
            Hủy phiếu trả
          </h2>
          <CancelForm
            label="Hủy phiếu trả"
            action={cancelReturnAction.bind(null, supplierReturn.id)}
          />
        </Card>
      ) : null}
    </div>
  );
}
