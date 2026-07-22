import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/modules/auth/session";
import { hasPermission } from "@/modules/permissions/service";
import { formatDate, formatMoney, formatQty } from "@/lib/format";
import { Card, PageHeader, Td, Th } from "@/components/ui";

export const metadata: Metadata = { title: "Giao dịch nguồn" };
export const dynamic = "force-dynamic";

const MOVEMENT_LABELS: Record<string, string> = {
  SUPPLIER_RECEIPT: "Nhận từ NCC",
  SUPPLIER_RETURN: "Trả NCC",
  CUSTOMER_DELIVERY: "Giao khách hàng",
  CUSTOMER_RETURN: "Khách trả lại",
  RECALL: "Thu hồi",
  POSITIVE_ADJUSTMENT: "Điều chỉnh tăng",
  NEGATIVE_ADJUSTMENT: "Điều chỉnh giảm",
};

const SOURCE_LABELS: Record<string, string> = {
  GoodsReceipt: "Phiếu nhận",
  SupplierReturn: "Phiếu trả NCC",
  DeliveryOrder: "Phiếu giao",
  CustomerReturn: "Phiếu trả lại/thu hồi",
};

/**
 * Drill-down: every source transaction behind one reconciliation row
 * (spec 10.5 — "bấm vào từng số để mở danh sách giao dịch tạo nên số đó").
 */
export default async function ItemTransactionsPage({
  params,
}: {
  params: Promise<{ tenderId: string; itemId: string }>;
}) {
  const ctx = await requirePermission("tender.read");
  const { tenderId, itemId } = await params;

  const item = await prisma.tenderItem.findFirst({
    where: { id: itemId, tenderId, organizationId: ctx.organizationId },
    select: { id: true, itemCode: true, itemName: true, unit: true },
  });
  if (!item) notFound();

  const includesCost =
    hasPermission(ctx, "purchasing.read") || hasPermission(ctx, "finance.read");
  const includesInvoice = hasPermission(ctx, "invoice.read");

  const [movements, allocations, acceptanceItems, adjustments, costAllocations, invoiceLines] =
    await Promise.all([
      prisma.itemMovement.findMany({
        where: { tenderItemId: item.id, organizationId: ctx.organizationId },
        orderBy: { transactionDate: "asc" },
      }),
      includesCost
        ? prisma.purchaseItemAllocation.findMany({
            where: { tenderItemId: item.id },
            include: {
              purchaseOrderItem: {
                include: {
                  purchaseOrder: {
                    select: {
                      id: true,
                      orderNumber: true,
                      status: true,
                      supplier: { select: { name: true } },
                    },
                  },
                },
              },
            },
          })
        : Promise.resolve([]),
      prisma.acceptanceItem.findMany({
        where: { tenderItemId: item.id },
        include: {
          acceptanceRecord: {
            select: { id: true, acceptanceNumber: true, acceptanceDate: true, status: true },
          },
        },
      }),
      prisma.acceptanceAdjustment.findMany({
        where: { tenderItemId: item.id },
      }),
      includesCost
        ? prisma.costAllocation.findMany({
            where: { tenderItemId: item.id },
            include: {
              directCost: {
                select: {
                  id: true,
                  costNumber: true,
                  description: true,
                  status: true,
                  costDate: true,
                },
              },
            },
          })
        : Promise.resolve([]),
      includesInvoice
        ? prisma.salesInvoiceItem.findMany({
            where: { tenderItemId: item.id },
            include: {
              salesInvoice: {
                select: {
                  id: true,
                  invoiceNumber: true,
                  invoiceDate: true,
                  status: true,
                },
              },
            },
          })
        : Promise.resolve([]),
    ]);

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader
        title={`Giao dịch nguồn — ${item.itemCode}`}
        subtitle={`${item.itemName} · mọi con số đối soát đều truy ngược được về các chứng từ dưới đây`}
      />

      <Card className="p-6">
        <h2 className="mb-3 text-sm font-semibold text-slate-900">
          Chuyển động hàng hóa ({movements.length})
        </h2>
        {movements.length > 0 ? (
          <table className="w-full">
            <thead className="border-b border-slate-200">
              <tr>
                <Th>Ngày</Th>
                <Th>Loại</Th>
                <Th className="text-right">Số lượng</Th>
                <Th>Chứng từ nguồn</Th>
                <Th>Trạng thái</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {movements.map((movement) => (
                <tr key={movement.id} className={movement.status === "CANCELLED" ? "opacity-50" : ""}>
                  <Td>{formatDate(movement.transactionDate)}</Td>
                  <Td>{MOVEMENT_LABELS[movement.movementType] ?? movement.movementType}</Td>
                  <Td className="text-right">
                    {formatQty(movement.quantity.toString())} {item.unit}
                  </Td>
                  <Td className="text-xs">
                    {SOURCE_LABELS[movement.sourceDocumentType] ?? movement.sourceDocumentType}
                  </Td>
                  <Td>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${movement.status === "CONFIRMED" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500 line-through"}`}
                    >
                      {movement.status === "CONFIRMED" ? "Đã xác nhận" : "Đã hủy"}
                    </span>
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-sm text-slate-400">Chưa có chuyển động nào</p>
        )}
      </Card>

      {includesCost ? (
        <Card className="p-6">
          <h2 className="mb-3 text-sm font-semibold text-slate-900">
            Phân bổ đơn mua ({allocations.length})
          </h2>
          {allocations.length > 0 ? (
            <table className="w-full">
              <thead className="border-b border-slate-200">
                <tr>
                  <Th>Đơn mua</Th>
                  <Th>NCC</Th>
                  <Th className="text-right">SL phân bổ</Th>
                  <Th className="text-right">Đơn giá mua</Th>
                  <Th>Trạng thái PO</Th>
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
                    <Td className="text-right">
                      {formatQty(allocation.quantity.toString())}
                    </Td>
                    <Td className="text-right">
                      {formatMoney(
                        allocation.purchaseOrderItem.unitPriceExcludingTax.toString(),
                      )}
                    </Td>
                    <Td className="text-xs">
                      {allocation.purchaseOrderItem.purchaseOrder.status}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-sm text-slate-400">Chưa phân bổ đơn mua nào</p>
          )}
        </Card>
      ) : null}

      <Card className="p-6">
        <h2 className="mb-3 text-sm font-semibold text-slate-900">
          Nghiệm thu ({acceptanceItems.length}) & điều chỉnh ({adjustments.length})
        </h2>
        {acceptanceItems.length > 0 || adjustments.length > 0 ? (
          <table className="w-full">
            <thead className="border-b border-slate-200">
              <tr>
                <Th>Chứng từ</Th>
                <Th>Ngày</Th>
                <Th className="text-right">Số lượng</Th>
                <Th>Trạng thái</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {acceptanceItems.map((acceptanceItem) => (
                <tr key={acceptanceItem.id}>
                  <Td>
                    <Link
                      href={`/tenders/${tenderId}/acceptances/${acceptanceItem.acceptanceRecord.id}`}
                      className="text-blue-600 hover:underline"
                    >
                      Biên bản {acceptanceItem.acceptanceRecord.acceptanceNumber}
                    </Link>
                  </Td>
                  <Td>{formatDate(acceptanceItem.acceptanceRecord.acceptanceDate)}</Td>
                  <Td className="text-right">
                    {formatQty(acceptanceItem.quantity.toString())}
                  </Td>
                  <Td className="text-xs">{acceptanceItem.acceptanceRecord.status}</Td>
                </tr>
              ))}
              {adjustments.map((adjustment) => (
                <tr key={adjustment.id}>
                  <Td>Điều chỉnh {adjustment.adjustmentNumber}</Td>
                  <Td>{formatDate(adjustment.adjustmentDate)}</Td>
                  <Td className="text-right">
                    {formatQty(adjustment.quantityDelta.toString())}
                  </Td>
                  <Td className="text-xs">{adjustment.status}</Td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-sm text-slate-400">Chưa có nghiệm thu</p>
        )}
      </Card>

      {includesInvoice && invoiceLines.length > 0 ? (
        <Card className="p-6">
          <h2 className="mb-3 text-sm font-semibold text-slate-900">
            Dòng hóa đơn ({invoiceLines.length})
          </h2>
          <table className="w-full">
            <thead className="border-b border-slate-200">
              <tr>
                <Th>Hóa đơn</Th>
                <Th>Ngày</Th>
                <Th className="text-right">SL</Th>
                <Th className="text-right">Đơn giá chưa VAT</Th>
                <Th>Trạng thái</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {invoiceLines.map((line) => (
                <tr key={line.id}>
                  <Td>
                    <Link
                      href={`/invoices/${line.salesInvoice.id}`}
                      className="text-blue-600 hover:underline"
                    >
                      {line.salesInvoice.invoiceNumber}
                    </Link>
                  </Td>
                  <Td>{formatDate(line.salesInvoice.invoiceDate)}</Td>
                  <Td className="text-right">{formatQty(line.quantity.toString())}</Td>
                  <Td className="text-right">
                    {formatMoney(line.unitPriceExcludingTax.toString())}
                  </Td>
                  <Td className="text-xs">{line.salesInvoice.status}</Td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : null}

      {includesCost && costAllocations.length > 0 ? (
        <Card className="p-6">
          <h2 className="mb-3 text-sm font-semibold text-slate-900">
            Chi phí phân bổ ({costAllocations.length})
          </h2>
          <table className="w-full">
            <thead className="border-b border-slate-200">
              <tr>
                <Th>Chi phí</Th>
                <Th>Ngày</Th>
                <Th className="text-right">Số tiền phân bổ</Th>
                <Th>Trạng thái</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {costAllocations.map((allocation) => (
                <tr key={allocation.id}>
                  <Td className="text-xs">
                    {allocation.directCost.costNumber} —{" "}
                    {allocation.directCost.description}
                  </Td>
                  <Td>{formatDate(allocation.directCost.costDate)}</Td>
                  <Td className="text-right">
                    {formatMoney(allocation.amount.toString())}
                  </Td>
                  <Td className="text-xs">{allocation.directCost.status}</Td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : null}
    </div>
  );
}
