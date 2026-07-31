import { prisma } from "@/lib/db";
import type { Decimal } from "@/lib/decimal";
import { d, sumDecimals, ZERO } from "@/lib/decimal";
import {
  ConflictError,
  InvalidStateError,
  NotFoundError,
  ValidationError,
} from "@/lib/errors";
import { nextDocumentNumber } from "@/lib/document-number";
import { writeAuditLog } from "@/modules/audit/service";
import type { AuthContext } from "@/modules/permissions/service";
import { assertPermission } from "@/modules/permissions/service";
import { emptyToNull } from "@/modules/customers/validation";
import { parseDateInput } from "@/modules/tenders/validation";
import { computeItemMoney } from "@/modules/tenders/money";
import type { Prisma } from "@/generated/prisma";
import {
  purchaseOrderItemSchema,
  purchaseOrderSchema,
  setAllocationsSchema,
  type PurchaseOrderInput,
  type PurchaseOrderItemInput,
  type SetAllocationsInput,
} from "./validation";

// ============================================================
// Purchase orders
// ============================================================

export interface OrderListParams {
  search?: string;
  supplierId?: string;
  status?: string;
  page?: number;
  pageSize?: number;
}

export async function listOrders(
  ctx: AuthContext,
  params: OrderListParams = {},
) {
  assertPermission(ctx, "purchasing.read");
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, params.pageSize ?? 20));

  const statusValues = ["DRAFT", "CONFIRMED", "CANCELLED"] as const;
  const status = statusValues.find((value) => value === params.status);

  const where: Prisma.PurchaseOrderWhereInput = {
    organizationId: ctx.organizationId,
    ...(status ? { status } : {}),
    ...(params.supplierId ? { supplierId: params.supplierId } : {}),
    ...(params.search
      ? { orderNumber: { contains: params.search, mode: "insensitive" } }
      : {}),
  };

  const [total, orders] = await Promise.all([
    prisma.purchaseOrder.count({ where }),
    prisma.purchaseOrder.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        supplier: { select: { id: true, name: true } },
        items: {
          select: {
            quantity: true,
            unitPriceExcludingTax: true,
            taxRate: true,
          },
        },
        _count: { select: { receipts: true } },
      },
    }),
  ]);

  return { orders, total, page, pageSize };
}

export async function getOrderById(ctx: AuthContext, orderId: string) {
  assertPermission(ctx, "purchasing.read");
  const order = await prisma.purchaseOrder.findFirst({
    where: { id: orderId, organizationId: ctx.organizationId },
    include: {
      supplier: { select: { id: true, code: true, name: true } },
      items: {
        orderBy: { sortOrder: "asc" },
        include: {
          allocations: {
            include: {
              tenderItem: {
                select: {
                  id: true,
                  itemCode: true,
                  itemName: true,
                  unit: true,
                  tenderId: true,
                  tender: { select: { id: true, code: true } },
                },
              },
            },
          },
        },
      },
      receipts: {
        orderBy: { createdAt: "desc" },
        include: { _count: { select: { items: true } } },
      },
    },
  });
  if (!order) throw new NotFoundError("Đơn mua", orderId);
  return order;
}

export async function createOrder(ctx: AuthContext, input: PurchaseOrderInput) {
  assertPermission(ctx, "purchasing.write");
  const data = purchaseOrderSchema.parse(input);

  const supplier = await prisma.supplier.findFirst({
    where: { id: data.supplierId, organizationId: ctx.organizationId },
    select: { id: true, name: true },
  });
  if (!supplier) throw new ValidationError("Nhà cung cấp không hợp lệ");

  const orderDate = parseDateInput(data.orderDate);
  if (!orderDate) throw new ValidationError("Ngày đặt hàng không hợp lệ");

  const providedOrderNumber = data.orderNumber?.trim() || null;

  if (providedOrderNumber) {
    const duplicate = await prisma.purchaseOrder.findUnique({
      where: {
        organizationId_orderNumber: {
          organizationId: ctx.organizationId,
          orderNumber: providedOrderNumber,
        },
      },
      select: { id: true },
    });
    if (duplicate) throw new ConflictError(`Số đơn mua "${providedOrderNumber}" đã tồn tại`);
  }

  return prisma.$transaction(async (tx) => {
    const orderNumber =
      providedOrderNumber ??
      (await nextDocumentNumber(tx, ctx.organizationId, "PO", (start, end) =>
        tx.purchaseOrder.count({
          where: {
            organizationId: ctx.organizationId,
            createdAt: { gte: start, lt: end },
          },
        }),
      ));

    const order = await tx.purchaseOrder.create({
      data: {
        organizationId: ctx.organizationId,
        supplierId: supplier.id,
        orderNumber,
        orderDate,
        expectedDeliveryDate: parseDateInput(data.expectedDeliveryDate),
        paymentTerms: emptyToNull(data.paymentTerms),
        notes: emptyToNull(data.notes),
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "purchasing.order_create",
      entityType: "PurchaseOrder",
      entityId: order.id,
      after: { orderNumber, supplier: supplier.name },
    });
    return order;
  });
}

async function getDraftOrder(ctx: AuthContext, orderId: string) {
  const order = await prisma.purchaseOrder.findFirst({
    where: { id: orderId, organizationId: ctx.organizationId },
    select: { id: true, status: true, orderNumber: true },
  });
  if (!order) throw new NotFoundError("Đơn mua", orderId);
  if (order.status !== "DRAFT") {
    throw new InvalidStateError(
      "Đơn mua đã xác nhận/hủy không thể sửa trực tiếp. Hủy đơn và tạo đơn mới nếu cần.",
    );
  }
  return order;
}

export async function addOrderItem(
  ctx: AuthContext,
  orderId: string,
  input: PurchaseOrderItemInput,
) {
  assertPermission(ctx, "purchasing.write");
  const data = purchaseOrderItemSchema.parse(input);
  const order = await getDraftOrder(ctx, orderId);

  const money = computeItemMoney({
    quantity: data.quantity,
    unitPriceExcludingTax: data.unitPriceExcludingTax,
    taxRate: data.taxRate,
    providedUnitPriceIncludingTax: data.unitPriceIncludingTax,
  });
  if (money.inclusivePriceMismatch) {
    throw new ValidationError(
      "Đơn giá có VAT không khớp với đơn giá chưa VAT × (1 + thuế suất)",
    );
  }

  const maxOrder = await prisma.purchaseOrderItem.aggregate({
    where: { purchaseOrderId: order.id },
    _max: { sortOrder: true },
  });

  return prisma.$transaction(async (tx) => {
    const item = await tx.purchaseOrderItem.create({
      data: {
        organizationId: ctx.organizationId,
        purchaseOrderId: order.id,
        itemCode: emptyToNull(data.itemCode),
        itemName: data.itemName,
        description: emptyToNull(data.description),
        unit: data.unit,
        quantity: data.quantity,
        unitPriceExcludingTax: data.unitPriceExcludingTax,
        taxRate: data.taxRate,
        taxAmount: money.taxAmount,
        unitPriceIncludingTax: money.unitPriceIncludingTax,
        sortOrder: (maxOrder._max.sortOrder ?? 0) + 1,
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "purchasing.order_item_add",
      entityType: "PurchaseOrderItem",
      entityId: item.id,
      after: {
        orderId: order.id,
        itemName: item.itemName,
        quantity: item.quantity,
        unitPriceExcludingTax: item.unitPriceExcludingTax,
      },
    });
    return item;
  });
}

export async function deleteOrderItem(ctx: AuthContext, orderItemId: string) {
  assertPermission(ctx, "purchasing.write");
  const item = await prisma.purchaseOrderItem.findFirst({
    where: { id: orderItemId, organizationId: ctx.organizationId },
    include: { purchaseOrder: { select: { id: true, status: true } } },
  });
  if (!item) throw new NotFoundError("Dòng đơn mua", orderItemId);
  if (item.purchaseOrder.status !== "DRAFT") {
    throw new InvalidStateError("Đơn mua đã xác nhận/hủy không thể sửa");
  }

  await prisma.$transaction(async (tx) => {
    await tx.purchaseOrderItem.delete({ where: { id: item.id } });
    await writeAuditLog(tx, ctx, {
      action: "purchasing.order_item_delete",
      entityType: "PurchaseOrderItem",
      entityId: item.id,
      before: { orderId: item.purchaseOrder.id, itemName: item.itemName },
    });
  });
}

/**
 * Replace the allocations of one PO line. Total allocated quantity must not
 * exceed the line quantity; every tender item must belong to the caller's
 * organization. DRAFT orders only.
 */
export async function setAllocations(
  ctx: AuthContext,
  orderItemId: string,
  input: SetAllocationsInput,
) {
  assertPermission(ctx, "purchasing.write");
  const data = setAllocationsSchema.parse(input);

  const item = await prisma.purchaseOrderItem.findFirst({
    where: { id: orderItemId, organizationId: ctx.organizationId },
    include: { purchaseOrder: { select: { id: true, status: true } } },
  });
  if (!item) throw new NotFoundError("Dòng đơn mua", orderItemId);
  if (item.purchaseOrder.status !== "DRAFT") {
    throw new InvalidStateError(
      "Đơn mua đã xác nhận/hủy — không thay đổi được phân bổ",
    );
  }

  // no duplicate tender items in one request
  const ids = data.allocations.map((allocation) => allocation.tenderItemId);
  if (new Set(ids).size !== ids.length) {
    throw new ValidationError("Một hàng hóa xuất hiện nhiều lần trong phân bổ");
  }

  const tenderItems = await prisma.tenderItem.findMany({
    where: { id: { in: ids }, organizationId: ctx.organizationId },
    select: { id: true, itemCode: true },
  });
  if (tenderItems.length !== ids.length) {
    throw new ValidationError("Hàng hóa phân bổ không hợp lệ");
  }

  const totalAllocated = sumDecimals(
    data.allocations.map((allocation) => allocation.quantity),
  );
  if (totalAllocated.greaterThan(d(item.quantity))) {
    throw new ValidationError(
      `Tổng phân bổ (${totalAllocated.toString()}) vượt số lượng dòng mua (${item.quantity.toString()})`,
    );
  }

  return prisma.$transaction(async (tx) => {
    await tx.purchaseItemAllocation.deleteMany({
      where: { purchaseOrderItemId: item.id },
    });
    for (const allocation of data.allocations) {
      await tx.purchaseItemAllocation.create({
        data: {
          organizationId: ctx.organizationId,
          purchaseOrderItemId: item.id,
          tenderItemId: allocation.tenderItemId,
          quantity: allocation.quantity,
          notes: allocation.notes?.trim() || null,
        },
      });
    }
    await writeAuditLog(tx, ctx, {
      action: "purchasing.order_item_allocate",
      entityType: "PurchaseOrderItem",
      entityId: item.id,
      after: {
        allocations: data.allocations.map((allocation) => ({
          tenderItemId: allocation.tenderItemId,
          quantity: allocation.quantity,
        })),
      },
    });
  });
}

export async function confirmOrder(ctx: AuthContext, orderId: string) {
  assertPermission(ctx, "purchasing.confirm");

  const order = await prisma.purchaseOrder.findFirst({
    where: { id: orderId, organizationId: ctx.organizationId },
    include: { _count: { select: { items: true } } },
  });
  if (!order) throw new NotFoundError("Đơn mua", orderId);
  if (order.status !== "DRAFT") {
    throw new InvalidStateError("Chỉ đơn mua ở trạng thái nháp mới xác nhận được");
  }
  if (order._count.items === 0) {
    throw new ValidationError("Đơn mua chưa có dòng hàng nào");
  }

  return prisma.$transaction(async (tx) => {
    const confirmed = await tx.purchaseOrder.update({
      where: { id: order.id },
      data: {
        status: "CONFIRMED",
        confirmedAt: new Date(),
        confirmedById: ctx.userId,
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "purchasing.order_confirm",
      entityType: "PurchaseOrder",
      entityId: order.id,
      before: { status: "DRAFT" },
      after: { status: "CONFIRMED" },
    });
    return confirmed;
  });
}

export async function cancelOrder(
  ctx: AuthContext,
  orderId: string,
  reason: string,
) {
  assertPermission(ctx, "purchasing.confirm");
  if (!reason.trim()) throw new ValidationError("Vui lòng nhập lý do hủy");

  const order = await prisma.purchaseOrder.findFirst({
    where: { id: orderId, organizationId: ctx.organizationId },
    include: {
      receipts: {
        where: { status: "CONFIRMED" },
        select: { id: true, receiptNumber: true },
      },
    },
  });
  if (!order) throw new NotFoundError("Đơn mua", orderId);
  if (order.status === "CANCELLED") {
    throw new InvalidStateError("Đơn mua đã ở trạng thái hủy");
  }
  if (order.receipts.length > 0) {
    throw new InvalidStateError(
      `Đơn mua còn ${order.receipts.length} phiếu nhận đã xác nhận (${order.receipts
        .map((receipt) => receipt.receiptNumber)
        .join(", ")}). Hủy các phiếu nhận trước.`,
    );
  }

  return prisma.$transaction(async (tx) => {
    const cancelled = await tx.purchaseOrder.update({
      where: { id: order.id },
      data: {
        status: "CANCELLED",
        cancelledAt: new Date(),
        cancelledById: ctx.userId,
        cancellationReason: reason.trim(),
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "purchasing.order_cancel",
      entityType: "PurchaseOrder",
      entityId: order.id,
      before: { status: order.status },
      after: { status: "CANCELLED", reason: reason.trim() },
    });
    return cancelled;
  });
}

// ============================================================
// Aggregates from CONFIRMED orders
// ============================================================

export interface OrderedAggregate {
  orderedQuantity: Decimal;
  committedCost: Decimal; // Σ allocation qty × PO line unit price (excl. VAT)
}

/** Ordered quantity + committed cost per tender item, from CONFIRMED POs. */
export async function orderedByTenderItem(
  organizationId: string,
  tenderId: string,
): Promise<Map<string, OrderedAggregate>> {
  const allocations = await prisma.purchaseItemAllocation.findMany({
    where: {
      organizationId,
      tenderItem: { tenderId },
      purchaseOrderItem: { purchaseOrder: { status: "CONFIRMED" } },
    },
    include: {
      purchaseOrderItem: { select: { unitPriceExcludingTax: true } },
    },
  });

  const result = new Map<string, OrderedAggregate>();
  for (const allocation of allocations) {
    const current = result.get(allocation.tenderItemId) ?? {
      orderedQuantity: ZERO,
      committedCost: ZERO,
    };
    const qty = d(allocation.quantity);
    result.set(allocation.tenderItemId, {
      orderedQuantity: current.orderedQuantity.plus(qty),
      committedCost: current.committedCost.plus(
        qty.times(d(allocation.purchaseOrderItem.unitPriceExcludingTax)),
      ),
    });
  }
  return result;
}

/** POs allocated to a tender (for the tender's purchasing tab). */
export async function listOrdersForTender(ctx: AuthContext, tenderId: string) {
  assertPermission(ctx, "purchasing.read");
  const allocations = await prisma.purchaseItemAllocation.findMany({
    where: {
      organizationId: ctx.organizationId,
      tenderItem: { tenderId },
    },
    include: {
      tenderItem: { select: { id: true, itemCode: true, itemName: true, unit: true } },
      purchaseOrderItem: {
        include: {
          purchaseOrder: {
            include: { supplier: { select: { id: true, name: true } } },
          },
        },
      },
    },
    orderBy: { purchaseOrderItem: { purchaseOrder: { createdAt: "desc" } } },
  });
  return allocations;
}
