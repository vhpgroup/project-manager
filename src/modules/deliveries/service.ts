import { prisma } from "@/lib/db";
import { d } from "@/lib/decimal";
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
import { onHand, quantitySummaryForItem } from "@/modules/inventory/stock";
import {
  parseSerials,
  serializeSerials,
} from "@/modules/inventory/serial-payload";
import {
  deliveryItemSchema,
  deliveryOrderSchema,
  deliveryPlanSchema,
  type DeliveryItemInput,
  type DeliveryOrderInput,
  type DeliveryPlanInput,
} from "./validation";

/**
 * Deliveries: goods held for a tender are shipped to the customer in one or
 * more delivery orders. Confirming writes CUSTOMER_DELIVERY movements and
 * flips serials to DELIVERED. Delivery is INDEPENDENT from acceptance —
 * delivered goods are never auto-accepted (rule 6.6).
 */

// ---------- Delivery plans (schedule entries, not financial documents) ----------

export async function listDeliveryPlans(ctx: AuthContext, tenderId: string) {
  assertPermission(ctx, "delivery.read");
  return prisma.deliveryPlan.findMany({
    where: { tenderId, organizationId: ctx.organizationId },
    orderBy: [{ plannedDate: "asc" }, { createdAt: "asc" }],
    include: { _count: { select: { deliveryOrders: true } } },
  });
}

export async function createDeliveryPlan(
  ctx: AuthContext,
  tenderId: string,
  input: DeliveryPlanInput,
) {
  assertPermission(ctx, "delivery.write");
  const data = deliveryPlanSchema.parse(input);

  const tender = await prisma.tender.findFirst({
    where: { id: tenderId, organizationId: ctx.organizationId },
    select: { id: true },
  });
  if (!tender) throw new NotFoundError("Gói thầu", tenderId);

  const providedPlanNumber = data.planNumber?.trim() || null;

  if (providedPlanNumber) {
    const duplicate = await prisma.deliveryPlan.findUnique({
      where: {
        organizationId_planNumber: {
          organizationId: ctx.organizationId,
          planNumber: providedPlanNumber,
        },
      },
      select: { id: true },
    });
    if (duplicate) throw new ConflictError(`Số kế hoạch giao "${providedPlanNumber}" đã tồn tại`);
  }

  return prisma.$transaction(async (tx) => {
    const planNumber =
      providedPlanNumber ??
      (await nextDocumentNumber(tx, ctx.organizationId, "DP", (start, end) =>
        tx.deliveryPlan.count({
          where: {
            organizationId: ctx.organizationId,
            createdAt: { gte: start, lt: end },
          },
        }),
      ));

    const plan = await tx.deliveryPlan.create({
      data: {
        organizationId: ctx.organizationId,
        tenderId: tender.id,
        planNumber,
        name: emptyToNull(data.name),
        plannedDate: parseDateInput(data.plannedDate),
        description: emptyToNull(data.description),
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "delivery.plan_create",
      entityType: "DeliveryPlan",
      entityId: plan.id,
      after: { tenderId: tender.id, planNumber },
    });
    return plan;
  });
}

export async function deleteDeliveryPlan(ctx: AuthContext, planId: string) {
  assertPermission(ctx, "delivery.write");
  const plan = await prisma.deliveryPlan.findFirst({
    where: { id: planId, organizationId: ctx.organizationId },
    include: { _count: { select: { deliveryOrders: true } } },
  });
  if (!plan) throw new NotFoundError("Kế hoạch giao", planId);
  if (plan._count.deliveryOrders > 0) {
    throw new InvalidStateError(
      "Kế hoạch đã có phiếu giao tham chiếu — không thể xóa",
    );
  }

  await prisma.$transaction(async (tx) => {
    await tx.deliveryPlan.delete({ where: { id: plan.id } });
    await writeAuditLog(tx, ctx, {
      action: "delivery.plan_delete",
      entityType: "DeliveryPlan",
      entityId: plan.id,
      before: { planNumber: plan.planNumber },
    });
  });
}

// ---------- Delivery orders ----------

export async function listDeliveryOrders(ctx: AuthContext, tenderId: string) {
  assertPermission(ctx, "delivery.read");
  return prisma.deliveryOrder.findMany({
    where: { tenderId, organizationId: ctx.organizationId },
    orderBy: { createdAt: "desc" },
    include: {
      deliveryPlan: { select: { id: true, planNumber: true } },
      items: {
        include: {
          tenderItem: {
            select: { id: true, itemCode: true, itemName: true, unit: true },
          },
        },
      },
    },
  });
}

export async function getDeliveryOrderById(
  ctx: AuthContext,
  deliveryOrderId: string,
) {
  assertPermission(ctx, "delivery.read");
  const order = await prisma.deliveryOrder.findFirst({
    where: { id: deliveryOrderId, organizationId: ctx.organizationId },
    include: {
      tender: { select: { id: true, code: true, name: true } },
      deliveryPlan: { select: { id: true, planNumber: true, name: true } },
      items: {
        include: {
          tenderItem: {
            select: {
              id: true,
              itemCode: true,
              itemName: true,
              unit: true,
              serialTrackingRequired: true,
            },
          },
        },
      },
    },
  });
  if (!order) throw new NotFoundError("Phiếu giao hàng", deliveryOrderId);
  return order;
}

export async function createDeliveryOrder(
  ctx: AuthContext,
  tenderId: string,
  input: DeliveryOrderInput,
) {
  assertPermission(ctx, "delivery.write");
  const data = deliveryOrderSchema.parse(input);

  const tender = await prisma.tender.findFirst({
    where: { id: tenderId, organizationId: ctx.organizationId },
    select: { id: true, code: true },
  });
  if (!tender) throw new NotFoundError("Gói thầu", tenderId);

  const deliveryDate = parseDateInput(data.deliveryDate);
  if (!deliveryDate) throw new ValidationError("Ngày giao không hợp lệ");

  const deliveryPlanId = data.deliveryPlanId?.trim() || null;
  if (deliveryPlanId) {
    const plan = await prisma.deliveryPlan.findFirst({
      where: {
        id: deliveryPlanId,
        tenderId: tender.id,
        organizationId: ctx.organizationId,
      },
      select: { id: true },
    });
    if (!plan) throw new ValidationError("Kế hoạch giao không hợp lệ");
  }

  const providedDeliveryNumber = data.deliveryNumber?.trim() || null;

  if (providedDeliveryNumber) {
    const duplicate = await prisma.deliveryOrder.findUnique({
      where: {
        organizationId_deliveryNumber: {
          organizationId: ctx.organizationId,
          deliveryNumber: providedDeliveryNumber,
        },
      },
      select: { id: true },
    });
    if (duplicate) {
      throw new ConflictError(`Số phiếu giao "${providedDeliveryNumber}" đã tồn tại`);
    }
  }

  return prisma.$transaction(async (tx) => {
    const deliveryNumber =
      providedDeliveryNumber ??
      (await nextDocumentNumber(tx, ctx.organizationId, "DO", (start, end) =>
        tx.deliveryOrder.count({
          where: {
            organizationId: ctx.organizationId,
            createdAt: { gte: start, lt: end },
          },
        }),
      ));

    const order = await tx.deliveryOrder.create({
      data: {
        organizationId: ctx.organizationId,
        tenderId: tender.id,
        deliveryPlanId,
        deliveryNumber,
        deliveryDate,
        deliveryAddress: emptyToNull(data.deliveryAddress),
        receiverName: emptyToNull(data.receiverName),
        vehicleInfo: emptyToNull(data.vehicleInfo),
        notes: emptyToNull(data.notes),
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "delivery.order_create",
      entityType: "DeliveryOrder",
      entityId: order.id,
      after: { tenderCode: tender.code, deliveryNumber },
    });
    return order;
  });
}

export async function addDeliveryItem(
  ctx: AuthContext,
  deliveryOrderId: string,
  input: DeliveryItemInput,
) {
  assertPermission(ctx, "delivery.write");
  const data = deliveryItemSchema.parse(input);

  const order = await prisma.deliveryOrder.findFirst({
    where: { id: deliveryOrderId, organizationId: ctx.organizationId },
    select: { id: true, status: true, tenderId: true },
  });
  if (!order) throw new NotFoundError("Phiếu giao hàng", deliveryOrderId);
  if (order.status !== "DRAFT") {
    throw new InvalidStateError("Phiếu giao đã xác nhận/hủy không thể sửa");
  }

  const tenderItem = await prisma.tenderItem.findFirst({
    where: {
      id: data.tenderItemId,
      tenderId: order.tenderId,
      organizationId: ctx.organizationId,
    },
    select: { id: true, itemCode: true, serialTrackingRequired: true },
  });
  if (!tenderItem) throw new ValidationError("Hàng hóa không thuộc gói thầu này");

  const serials = (data.serials ?? []).map((serial) => serial.trim()).filter(Boolean);
  if (tenderItem.serialTrackingRequired) {
    if (!d(data.quantity).isInteger()) {
      throw new ValidationError("Hàng theo dõi serial phải giao theo số lượng nguyên");
    }
    if (serials.length !== Number(data.quantity.toString())) {
      throw new ValidationError(
        `Hàng "${tenderItem.itemCode}" bắt buộc serial: cần đúng ${data.quantity.toString()} serial (đang có ${serials.length})`,
      );
    }
    const found = await prisma.serialNumber.findMany({
      where: { tenderItemId: tenderItem.id, serial: { in: serials } },
      select: { serial: true, status: true },
    });
    const foundBySerial = new Map(found.map((row) => [row.serial, row]));
    const problems: string[] = [];
    for (const serial of serials) {
      const row = foundBySerial.get(serial);
      if (!row) problems.push(`${serial} (không tồn tại)`);
      else if (row.status !== "IN_STOCK") problems.push(`${serial} (${row.status})`);
    }
    if (problems.length > 0) {
      throw new ValidationError(`Serial không hợp lệ: ${problems.join(", ")}`);
    }
  } else if (serials.length > 0) {
    throw new ValidationError(
      "Hàng hóa này không bật theo dõi serial — bỏ trống danh sách serial",
    );
  }

  return prisma.$transaction(async (tx) => {
    const item = await tx.deliveryItem.create({
      data: {
        organizationId: ctx.organizationId,
        deliveryOrderId: order.id,
        tenderItemId: tenderItem.id,
        quantity: data.quantity,
        notes: serializeSerials(serials, data.notes),
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "delivery.item_add",
      entityType: "DeliveryItem",
      entityId: item.id,
      after: {
        deliveryOrderId: order.id,
        tenderItemCode: tenderItem.itemCode,
        quantity: data.quantity,
        serialCount: serials.length,
      },
    });
    return item;
  });
}

export async function deleteDeliveryItem(
  ctx: AuthContext,
  deliveryItemId: string,
) {
  assertPermission(ctx, "delivery.write");
  const item = await prisma.deliveryItem.findFirst({
    where: { id: deliveryItemId, organizationId: ctx.organizationId },
    include: { deliveryOrder: { select: { id: true, status: true } } },
  });
  if (!item) throw new NotFoundError("Dòng phiếu giao", deliveryItemId);
  if (item.deliveryOrder.status !== "DRAFT") {
    throw new InvalidStateError("Phiếu giao đã xác nhận/hủy không thể sửa");
  }

  await prisma.$transaction(async (tx) => {
    await tx.deliveryItem.delete({ where: { id: item.id } });
    await writeAuditLog(tx, ctx, {
      action: "delivery.item_delete",
      entityType: "DeliveryItem",
      entityId: item.id,
      before: {
        deliveryOrderId: item.deliveryOrder.id,
        tenderItemId: item.tenderItemId,
        quantity: item.quantity,
      },
    });
  });
}

/**
 * Confirm the delivery: goods must be on hand (net received − net delivered);
 * serial items ship specific IN_STOCK serials. Writes CUSTOMER_DELIVERY
 * movements. Over-contract delivery is allowed but surfaces as a warning on
 * the reconciliation table (spec §13) — the hard guard is stock availability.
 */
export async function confirmDeliveryOrder(
  ctx: AuthContext,
  deliveryOrderId: string,
) {
  assertPermission(ctx, "delivery.confirm");

  const order = await prisma.deliveryOrder.findFirst({
    where: { id: deliveryOrderId, organizationId: ctx.organizationId },
    include: {
      items: {
        include: {
          tenderItem: {
            select: {
              id: true,
              itemCode: true,
              tenderId: true,
              serialTrackingRequired: true,
            },
          },
        },
      },
    },
  });
  if (!order) throw new NotFoundError("Phiếu giao hàng", deliveryOrderId);
  if (order.status !== "DRAFT") {
    throw new InvalidStateError("Chỉ phiếu giao ở trạng thái nháp mới xác nhận được");
  }
  if (order.items.length === 0) {
    throw new ValidationError("Phiếu giao chưa có dòng nào");
  }

  // Stock guard per tender item (across lines of this order).
  const byItem = new Map<string, ReturnType<typeof d>>();
  for (const item of order.items) {
    byItem.set(
      item.tenderItemId,
      (byItem.get(item.tenderItemId) ?? d(0)).plus(d(item.quantity)),
    );
  }
  for (const [tenderItemId, delivering] of byItem) {
    const summary = await quantitySummaryForItem(
      ctx.organizationId,
      tenderItemId,
    );
    const available = onHand(summary);
    if (delivering.greaterThan(available)) {
      const item = order.items.find((row) => row.tenderItemId === tenderItemId);
      throw new ValidationError(
        `Giao vượt số hàng đang giữ: "${item?.tenderItem.itemCode}" đang giữ ${available.toString()} nhưng giao ${delivering.toString()}. ` +
          "Nhận thêm hàng từ nhà cung cấp trước.",
      );
    }
  }

  return prisma.$transaction(async (tx) => {
    const confirmed = await tx.deliveryOrder.update({
      where: { id: order.id },
      data: {
        status: "CONFIRMED",
        confirmedAt: new Date(),
        confirmedById: ctx.userId,
      },
    });

    for (const item of order.items) {
      const movement = await tx.itemMovement.create({
        data: {
          organizationId: ctx.organizationId,
          tenderId: item.tenderItem.tenderId,
          tenderItemId: item.tenderItemId,
          movementType: "CUSTOMER_DELIVERY",
          quantity: item.quantity,
          transactionDate: order.deliveryDate,
          sourceDocumentType: "DeliveryOrder",
          sourceDocumentId: order.id,
          sourceDocumentItemId: item.id,
          createdById: ctx.userId,
        },
      });

      const serials = parseSerials(item.notes);
      if (serials.length > 0) {
        const serialRows = await tx.serialNumber.findMany({
          where: {
            tenderItemId: item.tenderItemId,
            serial: { in: serials },
          },
          select: { id: true, serial: true, status: true },
        });
        const invalid = serials.filter(
          (serial) =>
            !serialRows.some(
              (row) => row.serial === serial && row.status === "IN_STOCK",
            ),
        );
        if (invalid.length > 0) {
          throw new ValidationError(
            `Serial không còn khả dụng: ${invalid.join(", ")}`,
          );
        }
        await tx.serialNumber.updateMany({
          where: { id: { in: serialRows.map((row) => row.id) } },
          data: { status: "DELIVERED" },
        });
        await tx.serialMovement.createMany({
          data: serialRows.map((row) => ({
            organizationId: ctx.organizationId,
            serialNumberId: row.id,
            itemMovementId: movement.id,
            fromStatus: "IN_STOCK" as const,
            toStatus: "DELIVERED" as const,
            createdById: ctx.userId,
          })),
        });
      }
    }

    await writeAuditLog(tx, ctx, {
      action: "delivery.order_confirm",
      entityType: "DeliveryOrder",
      entityId: order.id,
      before: { status: "DRAFT" },
      after: {
        status: "CONFIRMED",
        lines: order.items.map((item) => ({
          tenderItemCode: item.tenderItem.itemCode,
          quantity: item.quantity,
        })),
      },
    });

    return confirmed;
  });
}

export async function cancelDeliveryOrder(
  ctx: AuthContext,
  deliveryOrderId: string,
  reason: string,
) {
  assertPermission(ctx, "delivery.confirm");
  if (!reason.trim()) throw new ValidationError("Vui lòng nhập lý do hủy");

  const order = await prisma.deliveryOrder.findFirst({
    where: { id: deliveryOrderId, organizationId: ctx.organizationId },
    include: {
      items: {
        include: {
          tenderItem: { select: { id: true, itemCode: true } },
        },
      },
    },
  });
  if (!order) throw new NotFoundError("Phiếu giao hàng", deliveryOrderId);
  if (order.status === "CANCELLED") {
    throw new InvalidStateError("Phiếu giao đã ở trạng thái hủy");
  }

  if (order.status === "CONFIRMED") {
    // Guard: cancelling must not push net delivered below customer returns.
    for (const item of order.items) {
      const summary = await quantitySummaryForItem(
        ctx.organizationId,
        item.tenderItemId,
      );
      const deliveredAfterCancel = summary.delivered.minus(d(item.quantity));
      if (
        deliveredAfterCancel.lessThan(
          summary.customerReturned.plus(summary.recalled),
        )
      ) {
        throw new InvalidStateError(
          `Không thể hủy: hàng "${item.tenderItem.itemCode}" đã có trả lại/thu hồi nhiều hơn phần giao còn lại`,
        );
      }
      // Serial guard: serials shipped by this order must still be DELIVERED.
      const serials = parseSerials(item.notes);
      if (serials.length > 0) {
        const changed = await prisma.serialNumber.findMany({
          where: {
            tenderItemId: item.tenderItemId,
            serial: { in: serials },
            status: { not: "DELIVERED" },
          },
          select: { serial: true, status: true },
        });
        if (changed.length > 0) {
          throw new InvalidStateError(
            `Không thể hủy: serial đã phát sinh nghiệp vụ khác (${changed
              .map((row) => `${row.serial}:${row.status}`)
              .join(", ")})`,
          );
        }
      }
    }
  }

  return prisma.$transaction(async (tx) => {
    const cancelled = await tx.deliveryOrder.update({
      where: { id: order.id },
      data: {
        status: "CANCELLED",
        cancelledAt: new Date(),
        cancelledById: ctx.userId,
        cancellationReason: reason.trim(),
      },
    });

    await tx.itemMovement.updateMany({
      where: {
        sourceDocumentType: "DeliveryOrder",
        sourceDocumentId: order.id,
        status: "CONFIRMED",
      },
      data: { status: "CANCELLED", cancelledAt: new Date() },
    });

    for (const item of order.items) {
      const serials = parseSerials(item.notes);
      if (serials.length > 0) {
        const rows = await tx.serialNumber.findMany({
          where: {
            tenderItemId: item.tenderItemId,
            serial: { in: serials },
            status: "DELIVERED",
          },
          select: { id: true },
        });
        await tx.serialNumber.updateMany({
          where: { id: { in: rows.map((row) => row.id) } },
          data: { status: "IN_STOCK" },
        });
        await tx.serialMovement.createMany({
          data: rows.map((row) => ({
            organizationId: ctx.organizationId,
            serialNumberId: row.id,
            fromStatus: "DELIVERED" as const,
            toStatus: "IN_STOCK" as const,
            createdById: ctx.userId,
          })),
        });
      }
    }

    await writeAuditLog(tx, ctx, {
      action: "delivery.order_cancel",
      entityType: "DeliveryOrder",
      entityId: order.id,
      before: { status: order.status },
      after: { status: "CANCELLED", reason: reason.trim() },
    });

    return cancelled;
  });
}
