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
import {
  goodsReceiptItemSchema,
  goodsReceiptSchema,
  type GoodsReceiptInput,
  type GoodsReceiptItemInput,
} from "@/modules/purchasing/validation";
import { receivedByAllocationPair } from "./stock";

/**
 * Goods receipts: a PO is received in one or more receipts. Receipt lines
 * target an allocation pair (PO line × tender item). Confirming a receipt
 * writes SUPPLIER_RECEIPT movements and creates serial numbers; cancelling
 * marks the movements CANCELLED (never deleted) and removes unused serials.
 */

export async function listReceipts(ctx: AuthContext, purchaseOrderId: string) {
  assertPermission(ctx, "inventory.read");
  return prisma.goodsReceipt.findMany({
    where: { purchaseOrderId, organizationId: ctx.organizationId },
    orderBy: { createdAt: "desc" },
    include: {
      items: {
        include: {
          tenderItem: { select: { id: true, itemCode: true, itemName: true, unit: true } },
          purchaseOrderItem: { select: { id: true, itemName: true } },
          serialNumbers: { select: { id: true, serial: true, status: true } },
        },
      },
    },
  });
}

export async function getReceiptById(ctx: AuthContext, receiptId: string) {
  assertPermission(ctx, "inventory.read");
  const receipt = await prisma.goodsReceipt.findFirst({
    where: { id: receiptId, organizationId: ctx.organizationId },
    include: {
      purchaseOrder: {
        include: { supplier: { select: { id: true, name: true } } },
      },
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
          purchaseOrderItem: { select: { id: true, itemName: true } },
          serialNumbers: { select: { id: true, serial: true, status: true } },
        },
      },
    },
  });
  if (!receipt) throw new NotFoundError("Phiếu nhận hàng", receiptId);
  return receipt;
}

export async function createReceipt(
  ctx: AuthContext,
  purchaseOrderId: string,
  input: GoodsReceiptInput,
) {
  assertPermission(ctx, "inventory.write");
  const data = goodsReceiptSchema.parse(input);

  const order = await prisma.purchaseOrder.findFirst({
    where: { id: purchaseOrderId, organizationId: ctx.organizationId },
    select: { id: true, status: true, orderNumber: true },
  });
  if (!order) throw new NotFoundError("Đơn mua", purchaseOrderId);
  if (order.status !== "CONFIRMED") {
    throw new InvalidStateError(
      "Chỉ nhận hàng cho đơn mua đã xác nhận",
    );
  }

  const receiptDate = parseDateInput(data.receiptDate);
  if (!receiptDate) throw new ValidationError("Ngày nhận hàng không hợp lệ");

  const providedReceiptNumber = data.receiptNumber?.trim() || null;

  if (providedReceiptNumber) {
    const duplicate = await prisma.goodsReceipt.findUnique({
      where: {
        organizationId_receiptNumber: {
          organizationId: ctx.organizationId,
          receiptNumber: providedReceiptNumber,
        },
      },
      select: { id: true },
    });
    if (duplicate) {
      throw new ConflictError(`Số phiếu nhận "${providedReceiptNumber}" đã tồn tại`);
    }
  }

  return prisma.$transaction(async (tx) => {
    const receiptNumber =
      providedReceiptNumber ??
      (await nextDocumentNumber(tx, ctx.organizationId, "GR", (start, end) =>
        tx.goodsReceipt.count({
          where: {
            organizationId: ctx.organizationId,
            createdAt: { gte: start, lt: end },
          },
        }),
      ));

    const receipt = await tx.goodsReceipt.create({
      data: {
        organizationId: ctx.organizationId,
        purchaseOrderId: order.id,
        receiptNumber,
        receiptDate,
        notes: emptyToNull(data.notes),
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "inventory.receipt_create",
      entityType: "GoodsReceipt",
      entityId: receipt.id,
      after: { receiptNumber, orderNumber: order.orderNumber },
    });
    return receipt;
  });
}

export async function addReceiptItem(
  ctx: AuthContext,
  receiptId: string,
  input: GoodsReceiptItemInput,
) {
  assertPermission(ctx, "inventory.write");
  const data = goodsReceiptItemSchema.parse(input);

  const receipt = await prisma.goodsReceipt.findFirst({
    where: { id: receiptId, organizationId: ctx.organizationId },
    select: { id: true, status: true, purchaseOrderId: true },
  });
  if (!receipt) throw new NotFoundError("Phiếu nhận hàng", receiptId);
  if (receipt.status !== "DRAFT") {
    throw new InvalidStateError("Phiếu nhận đã xác nhận/hủy không thể sửa");
  }

  // The (PO line, tender item) pair must be an allocation of this order.
  const allocation = await prisma.purchaseItemAllocation.findFirst({
    where: {
      organizationId: ctx.organizationId,
      purchaseOrderItemId: data.purchaseOrderItemId,
      tenderItemId: data.tenderItemId,
      purchaseOrderItem: { purchaseOrderId: receipt.purchaseOrderId },
    },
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
  });
  if (!allocation) {
    throw new ValidationError(
      "Dòng nhận không khớp phân bổ nào của đơn mua (kiểm tra dòng mua và hàng hóa)",
    );
  }

  const serials = (data.serials ?? []).map((serial) => serial.trim()).filter(Boolean);
  if (allocation.tenderItem.serialTrackingRequired) {
    if (!d(data.quantity).isInteger()) {
      throw new ValidationError(
        "Hàng theo dõi serial phải nhận theo số lượng nguyên",
      );
    }
    if (serials.length !== Number(data.quantity.toString())) {
      throw new ValidationError(
        `Hàng "${allocation.tenderItem.itemCode}" bắt buộc serial: cần đúng ${data.quantity.toString()} serial (đang có ${serials.length})`,
      );
    }
    const uniqueSerials = new Set(serials);
    if (uniqueSerials.size !== serials.length) {
      throw new ValidationError("Danh sách serial có giá trị trùng nhau");
    }
    const existing = await prisma.serialNumber.findMany({
      where: {
        tenderItemId: allocation.tenderItemId,
        serial: { in: serials },
      },
      select: { serial: true },
    });
    if (existing.length > 0) {
      throw new ConflictError(
        `Serial đã tồn tại cho hàng hóa này: ${existing.map((row) => row.serial).join(", ")}`,
      );
    }
  } else if (serials.length > 0) {
    throw new ValidationError(
      "Hàng hóa này không bật theo dõi serial — bỏ trống danh sách serial",
    );
  }

  return prisma.$transaction(async (tx) => {
    const item = await tx.goodsReceiptItem.create({
      data: {
        organizationId: ctx.organizationId,
        goodsReceiptId: receipt.id,
        purchaseOrderItemId: data.purchaseOrderItemId,
        tenderItemId: data.tenderItemId,
        quantity: data.quantity,
        notes: data.notes?.trim() || null,
        // Serials are created with the DRAFT line and activated at confirm.
        serialNumbers: {
          create: serials.map((serial) => ({
            organizationId: ctx.organizationId,
            tenderId: allocation.tenderItem.tenderId,
            tenderItemId: data.tenderItemId,
            serial,
          })),
        },
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "inventory.receipt_item_add",
      entityType: "GoodsReceiptItem",
      entityId: item.id,
      after: {
        receiptId: receipt.id,
        tenderItemCode: allocation.tenderItem.itemCode,
        quantity: data.quantity,
        serialCount: serials.length,
      },
    });
    return item;
  });
}

export async function deleteReceiptItem(ctx: AuthContext, receiptItemId: string) {
  assertPermission(ctx, "inventory.write");
  const item = await prisma.goodsReceiptItem.findFirst({
    where: { id: receiptItemId, organizationId: ctx.organizationId },
    include: { goodsReceipt: { select: { id: true, status: true } } },
  });
  if (!item) throw new NotFoundError("Dòng phiếu nhận", receiptItemId);
  if (item.goodsReceipt.status !== "DRAFT") {
    throw new InvalidStateError("Phiếu nhận đã xác nhận/hủy không thể sửa");
  }

  await prisma.$transaction(async (tx) => {
    await tx.serialNumber.deleteMany({
      where: { goodsReceiptItemId: item.id },
    });
    await tx.goodsReceiptItem.delete({ where: { id: item.id } });
    await writeAuditLog(tx, ctx, {
      action: "inventory.receipt_item_delete",
      entityType: "GoodsReceiptItem",
      entityId: item.id,
      before: {
        receiptId: item.goodsReceipt.id,
        tenderItemId: item.tenderItemId,
        quantity: item.quantity,
      },
    });
  });
}

/**
 * Confirm the receipt: validates over-receipt against allocations, then
 * writes SUPPLIER_RECEIPT movements (one per line) and activates serials.
 */
export async function confirmReceipt(ctx: AuthContext, receiptId: string) {
  assertPermission(ctx, "inventory.confirm");

  const receipt = await prisma.goodsReceipt.findFirst({
    where: { id: receiptId, organizationId: ctx.organizationId },
    include: {
      items: {
        include: {
          tenderItem: { select: { id: true, itemCode: true, tenderId: true } },
          serialNumbers: { select: { id: true } },
        },
      },
    },
  });
  if (!receipt) throw new NotFoundError("Phiếu nhận hàng", receiptId);
  if (receipt.status !== "DRAFT") {
    throw new InvalidStateError("Chỉ phiếu nhận ở trạng thái nháp mới xác nhận được");
  }
  if (receipt.items.length === 0) {
    throw new ValidationError("Phiếu nhận chưa có dòng nào");
  }

  // Over-receipt guard: confirmed receipts + this receipt ≤ allocation, per pair.
  const alreadyReceived = await receivedByAllocationPair(
    ctx.organizationId,
    receipt.purchaseOrderId,
  );
  const allocations = await prisma.purchaseItemAllocation.findMany({
    where: {
      organizationId: ctx.organizationId,
      purchaseOrderItem: { purchaseOrderId: receipt.purchaseOrderId },
    },
    select: { purchaseOrderItemId: true, tenderItemId: true, quantity: true },
  });
  const allocationByPair = new Map(
    allocations.map((allocation) => [
      `${allocation.purchaseOrderItemId}:${allocation.tenderItemId}`,
      d(allocation.quantity),
    ]),
  );

  const thisReceiptByPair = new Map<string, ReturnType<typeof d>>();
  for (const item of receipt.items) {
    const key = `${item.purchaseOrderItemId}:${item.tenderItemId}`;
    thisReceiptByPair.set(
      key,
      (thisReceiptByPair.get(key) ?? d(0)).plus(d(item.quantity)),
    );
  }
  for (const [key, incoming] of thisReceiptByPair) {
    const allocated = allocationByPair.get(key);
    if (!allocated) {
      throw new ValidationError("Dòng nhận không khớp phân bổ của đơn mua");
    }
    const previous = alreadyReceived.get(key) ?? d(0);
    if (previous.plus(incoming).greaterThan(allocated)) {
      throw new ValidationError(
        `Nhận vượt phân bổ: đã nhận ${previous.toString()}, nhận thêm ${incoming.toString()} > phân bổ ${allocated.toString()}. ` +
          "Điều chỉnh đơn mua/phân bổ trước khi nhận thêm.",
      );
    }
  }

  return prisma.$transaction(async (tx) => {
    const confirmed = await tx.goodsReceipt.update({
      where: { id: receipt.id },
      data: {
        status: "CONFIRMED",
        confirmedAt: new Date(),
        confirmedById: ctx.userId,
      },
    });

    for (const item of receipt.items) {
      const movement = await tx.itemMovement.create({
        data: {
          organizationId: ctx.organizationId,
          tenderId: item.tenderItem.tenderId,
          tenderItemId: item.tenderItemId,
          movementType: "SUPPLIER_RECEIPT",
          quantity: item.quantity,
          transactionDate: receipt.receiptDate,
          sourceDocumentType: "GoodsReceipt",
          sourceDocumentId: receipt.id,
          sourceDocumentItemId: item.id,
          createdById: ctx.userId,
        },
      });
      if (item.serialNumbers.length > 0) {
        await tx.serialMovement.createMany({
          data: item.serialNumbers.map((serial) => ({
            organizationId: ctx.organizationId,
            serialNumberId: serial.id,
            itemMovementId: movement.id,
            fromStatus: null,
            toStatus: "IN_STOCK" as const,
            createdById: ctx.userId,
          })),
        });
      }
    }

    await writeAuditLog(tx, ctx, {
      action: "inventory.receipt_confirm",
      entityType: "GoodsReceipt",
      entityId: receipt.id,
      before: { status: "DRAFT" },
      after: {
        status: "CONFIRMED",
        lines: receipt.items.map((item) => ({
          tenderItemCode: item.tenderItem.itemCode,
          quantity: item.quantity,
        })),
      },
    });

    return confirmed;
  });
}

/**
 * Cancel a confirmed (or draft) receipt. Movements are marked CANCELLED
 * (kept for traceability); serials created by this receipt are removed if
 * still IN_STOCK and untouched by later documents.
 */
export async function cancelReceipt(
  ctx: AuthContext,
  receiptId: string,
  reason: string,
) {
  assertPermission(ctx, "inventory.confirm");
  if (!reason.trim()) throw new ValidationError("Vui lòng nhập lý do hủy");

  const receipt = await prisma.goodsReceipt.findFirst({
    where: { id: receiptId, organizationId: ctx.organizationId },
    include: {
      items: {
        include: {
          serialNumbers: { select: { id: true, serial: true, status: true } },
          tenderItem: { select: { id: true, itemCode: true } },
        },
      },
    },
  });
  if (!receipt) throw new NotFoundError("Phiếu nhận hàng", receiptId);
  if (receipt.status === "CANCELLED") {
    throw new InvalidStateError("Phiếu nhận đã ở trạng thái hủy");
  }

  // Serials no longer in stock (delivered/returned) block the cancellation.
  const blockedSerials = receipt.items.flatMap((item) =>
    item.serialNumbers.filter((serial) => serial.status !== "IN_STOCK"),
  );
  if (blockedSerials.length > 0) {
    throw new InvalidStateError(
      `Không thể hủy: serial đã phát sinh nghiệp vụ khác (${blockedSerials
        .map((serial) => serial.serial)
        .join(", ")})`,
    );
  }

  // Quantity guard: cancelling must not push net received below what has
  // already been returned to the supplier for any line. One grouped query
  // for every line of the receipt (was one query per line — N+1).
  if (receipt.status === "CONFIRMED") {
    const grouped = await prisma.itemMovement.groupBy({
      by: ["tenderItemId", "movementType"],
      where: {
        organizationId: ctx.organizationId,
        tenderItemId: { in: receipt.items.map((item) => item.tenderItemId) },
        status: "CONFIRMED",
        movementType: { in: ["SUPPLIER_RECEIPT", "SUPPLIER_RETURN"] },
      },
      _sum: { quantity: true },
    });
    const totals = new Map<string, ReturnType<typeof d>>();
    for (const row of grouped) {
      totals.set(
        `${row.tenderItemId}:${row.movementType}`,
        d(row._sum.quantity ?? 0),
      );
    }
    for (const item of receipt.items) {
      const received =
        totals.get(`${item.tenderItemId}:SUPPLIER_RECEIPT`) ?? d(0);
      const returned =
        totals.get(`${item.tenderItemId}:SUPPLIER_RETURN`) ?? d(0);
      if (received.minus(d(item.quantity)).lessThan(returned)) {
        throw new InvalidStateError(
          `Không thể hủy: hàng "${item.tenderItem.itemCode}" đã trả nhà cung cấp nhiều hơn phần nhận còn lại`,
        );
      }
    }
  }

  return prisma.$transaction(async (tx) => {
    const cancelled = await tx.goodsReceipt.update({
      where: { id: receipt.id },
      data: {
        status: "CANCELLED",
        cancelledAt: new Date(),
        cancelledById: ctx.userId,
        cancellationReason: reason.trim(),
      },
    });

    // Reverse by marking movements CANCELLED — rows are never deleted.
    await tx.itemMovement.updateMany({
      where: {
        sourceDocumentType: "GoodsReceipt",
        sourceDocumentId: receipt.id,
        status: "CONFIRMED",
      },
      data: { status: "CANCELLED", cancelledAt: new Date() },
    });

    // Serials from this receipt vanish with it (they never existed
    // business-wise); their serial-movement rows cascade. Single batched
    // delete across every line (was one delete per line).
    const serialItemIds = receipt.items
      .filter((item) => item.serialNumbers.length > 0)
      .map((item) => item.id);
    if (serialItemIds.length > 0) {
      await tx.serialNumber.deleteMany({
        where: {
          goodsReceiptItemId: { in: serialItemIds },
          status: "IN_STOCK",
        },
      });
    }

    await writeAuditLog(tx, ctx, {
      action: "inventory.receipt_cancel",
      entityType: "GoodsReceipt",
      entityId: receipt.id,
      before: { status: receipt.status },
      after: { status: "CANCELLED", reason: reason.trim() },
    });

    return cancelled;
  });
}
