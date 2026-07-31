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
  supplierReturnItemSchema,
  supplierReturnSchema,
  type SupplierReturnInput,
  type SupplierReturnItemInput,
} from "@/modules/purchasing/validation";
import { netReceived, quantitySummaryForItem } from "./stock";

/**
 * Supplier returns: goods received for a tender are sent back to the
 * supplier. Confirming writes SUPPLIER_RETURN movements and flips serials to
 * RETURNED_TO_SUPPLIER; cancelling reverses both (movements are marked
 * CANCELLED, serials flip back to IN_STOCK).
 */

export async function listReturns(
  ctx: AuthContext,
  params: { supplierId?: string; purchaseOrderId?: string } = {},
) {
  assertPermission(ctx, "inventory.read");
  return prisma.supplierReturn.findMany({
    where: {
      organizationId: ctx.organizationId,
      ...(params.supplierId ? { supplierId: params.supplierId } : {}),
      ...(params.purchaseOrderId
        ? { purchaseOrderId: params.purchaseOrderId }
        : {}),
    },
    orderBy: { createdAt: "desc" },
    include: {
      supplier: { select: { id: true, name: true } },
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

export async function getReturnById(ctx: AuthContext, returnId: string) {
  assertPermission(ctx, "inventory.read");
  const supplierReturn = await prisma.supplierReturn.findFirst({
    where: { id: returnId, organizationId: ctx.organizationId },
    include: {
      supplier: { select: { id: true, name: true } },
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
  if (!supplierReturn) throw new NotFoundError("Phiếu trả hàng", returnId);
  return supplierReturn;
}

export async function createReturn(
  ctx: AuthContext,
  input: SupplierReturnInput,
) {
  assertPermission(ctx, "inventory.write");
  const data = supplierReturnSchema.parse(input);

  const supplier = await prisma.supplier.findFirst({
    where: { id: data.supplierId, organizationId: ctx.organizationId },
    select: { id: true, name: true },
  });
  if (!supplier) throw new ValidationError("Nhà cung cấp không hợp lệ");

  const purchaseOrderId = data.purchaseOrderId?.trim() || null;
  if (purchaseOrderId) {
    const order = await prisma.purchaseOrder.findFirst({
      where: {
        id: purchaseOrderId,
        organizationId: ctx.organizationId,
        supplierId: supplier.id,
      },
      select: { id: true },
    });
    if (!order) {
      throw new ValidationError("Đơn mua không hợp lệ hoặc không thuộc nhà cung cấp này");
    }
  }

  const returnDate = parseDateInput(data.returnDate);
  if (!returnDate) throw new ValidationError("Ngày trả hàng không hợp lệ");

  const providedReturnNumber = data.returnNumber?.trim() || null;

  if (providedReturnNumber) {
    const duplicate = await prisma.supplierReturn.findUnique({
      where: {
        organizationId_returnNumber: {
          organizationId: ctx.organizationId,
          returnNumber: providedReturnNumber,
        },
      },
      select: { id: true },
    });
    if (duplicate) {
      throw new ConflictError(`Số phiếu trả "${providedReturnNumber}" đã tồn tại`);
    }
  }

  return prisma.$transaction(async (tx) => {
    const returnNumber =
      providedReturnNumber ??
      (await nextDocumentNumber(tx, ctx.organizationId, "SR", (start, end) =>
        tx.supplierReturn.count({
          where: {
            organizationId: ctx.organizationId,
            createdAt: { gte: start, lt: end },
          },
        }),
      ));

    const supplierReturn = await tx.supplierReturn.create({
      data: {
        organizationId: ctx.organizationId,
        supplierId: supplier.id,
        purchaseOrderId,
        returnNumber,
        returnDate,
        reason: emptyToNull(data.reason),
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "inventory.return_create",
      entityType: "SupplierReturn",
      entityId: supplierReturn.id,
      after: { returnNumber, supplier: supplier.name },
    });
    return supplierReturn;
  });
}

/** Serial strings attached per return item (kept in memory until confirm). */
export async function addReturnItem(
  ctx: AuthContext,
  returnId: string,
  input: SupplierReturnItemInput,
) {
  assertPermission(ctx, "inventory.write");
  const data = supplierReturnItemSchema.parse(input);

  const supplierReturn = await prisma.supplierReturn.findFirst({
    where: { id: returnId, organizationId: ctx.organizationId },
    select: { id: true, status: true },
  });
  if (!supplierReturn) throw new NotFoundError("Phiếu trả hàng", returnId);
  if (supplierReturn.status !== "DRAFT") {
    throw new InvalidStateError("Phiếu trả đã xác nhận/hủy không thể sửa");
  }

  const tenderItem = await prisma.tenderItem.findFirst({
    where: { id: data.tenderItemId, organizationId: ctx.organizationId },
    select: { id: true, itemCode: true, serialTrackingRequired: true },
  });
  if (!tenderItem) throw new ValidationError("Hàng hóa không hợp lệ");

  const serials = (data.serials ?? []).map((serial) => serial.trim()).filter(Boolean);
  if (tenderItem.serialTrackingRequired) {
    if (!d(data.quantity).isInteger()) {
      throw new ValidationError("Hàng theo dõi serial phải trả theo số lượng nguyên");
    }
    if (serials.length !== Number(data.quantity.toString())) {
      throw new ValidationError(
        `Hàng "${tenderItem.itemCode}" bắt buộc serial: cần đúng ${data.quantity.toString()} serial (đang có ${serials.length})`,
      );
    }
    // Serials must exist and be IN_STOCK for this item.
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
    const item = await tx.supplierReturnItem.create({
      data: {
        organizationId: ctx.organizationId,
        supplierReturnId: supplierReturn.id,
        tenderItemId: tenderItem.id,
        purchaseOrderItemId: data.purchaseOrderItemId?.trim() || null,
        quantity: data.quantity,
        // store serial list in notes-free structured way: reuse notes field is
        // messy; serials resolved again at confirm from this JSON note.
        notes: serials.length > 0 ? JSON.stringify({ serials }) : data.notes?.trim() || null,
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "inventory.return_item_add",
      entityType: "SupplierReturnItem",
      entityId: item.id,
      after: {
        returnId: supplierReturn.id,
        tenderItemCode: tenderItem.itemCode,
        quantity: data.quantity,
        serialCount: serials.length,
      },
    });
    return item;
  });
}

function parseSerialsFromNotes(notes: string | null): string[] {
  if (!notes) return [];
  try {
    const parsed: unknown = JSON.parse(notes);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      "serials" in parsed &&
      Array.isArray((parsed as { serials: unknown }).serials)
    ) {
      return (parsed as { serials: unknown[] }).serials.filter(
        (value): value is string => typeof value === "string",
      );
    }
  } catch {
    // plain notes — no serials
  }
  return [];
}

/**
 * Confirm the return: validates available net-received quantity per item,
 * writes SUPPLIER_RETURN movements and flips serials.
 */
export async function confirmReturn(ctx: AuthContext, returnId: string) {
  assertPermission(ctx, "inventory.confirm");

  const supplierReturn = await prisma.supplierReturn.findFirst({
    where: { id: returnId, organizationId: ctx.organizationId },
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
  if (!supplierReturn) throw new NotFoundError("Phiếu trả hàng", returnId);
  if (supplierReturn.status !== "DRAFT") {
    throw new InvalidStateError("Chỉ phiếu trả ở trạng thái nháp mới xác nhận được");
  }
  if (supplierReturn.items.length === 0) {
    throw new ValidationError("Phiếu trả chưa có dòng nào");
  }

  // Availability guard per tender item: on-hand from supplier (net received)
  // must cover the return quantity.
  const byItem = new Map<string, ReturnType<typeof d>>();
  for (const item of supplierReturn.items) {
    byItem.set(
      item.tenderItemId,
      (byItem.get(item.tenderItemId) ?? d(0)).plus(d(item.quantity)),
    );
  }
  for (const [tenderItemId, returning] of byItem) {
    const summary = await quantitySummaryForItem(
      ctx.organizationId,
      tenderItemId,
    );
    const available = netReceived(summary);
    if (returning.greaterThan(available)) {
      const item = supplierReturn.items.find(
        (row) => row.tenderItemId === tenderItemId,
      );
      throw new ValidationError(
        `Trả vượt số đã nhận: hàng "${item?.tenderItem.itemCode}" còn ${available.toString()} nhưng trả ${returning.toString()}`,
      );
    }
  }

  return prisma.$transaction(async (tx) => {
    const confirmed = await tx.supplierReturn.update({
      where: { id: supplierReturn.id },
      data: {
        status: "CONFIRMED",
        confirmedAt: new Date(),
        confirmedById: ctx.userId,
      },
    });

    for (const item of supplierReturn.items) {
      const movement = await tx.itemMovement.create({
        data: {
          organizationId: ctx.organizationId,
          tenderId: item.tenderItem.tenderId,
          tenderItemId: item.tenderItemId,
          movementType: "SUPPLIER_RETURN",
          quantity: item.quantity,
          transactionDate: supplierReturn.returnDate,
          sourceDocumentType: "SupplierReturn",
          sourceDocumentId: supplierReturn.id,
          sourceDocumentItemId: item.id,
          createdById: ctx.userId,
        },
      });

      const serials = parseSerialsFromNotes(item.notes);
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
          data: { status: "RETURNED_TO_SUPPLIER" },
        });
        await tx.serialMovement.createMany({
          data: serialRows.map((row) => ({
            organizationId: ctx.organizationId,
            serialNumberId: row.id,
            itemMovementId: movement.id,
            fromStatus: "IN_STOCK" as const,
            toStatus: "RETURNED_TO_SUPPLIER" as const,
            createdById: ctx.userId,
          })),
        });
      }
    }

    await writeAuditLog(tx, ctx, {
      action: "inventory.return_confirm",
      entityType: "SupplierReturn",
      entityId: supplierReturn.id,
      before: { status: "DRAFT" },
      after: {
        status: "CONFIRMED",
        lines: supplierReturn.items.map((item) => ({
          tenderItemCode: item.tenderItem.itemCode,
          quantity: item.quantity,
        })),
      },
    });

    return confirmed;
  });
}

export async function cancelReturn(
  ctx: AuthContext,
  returnId: string,
  reason: string,
) {
  assertPermission(ctx, "inventory.confirm");
  if (!reason.trim()) throw new ValidationError("Vui lòng nhập lý do hủy");

  const supplierReturn = await prisma.supplierReturn.findFirst({
    where: { id: returnId, organizationId: ctx.organizationId },
    include: { items: true },
  });
  if (!supplierReturn) throw new NotFoundError("Phiếu trả hàng", returnId);
  if (supplierReturn.status === "CANCELLED") {
    throw new InvalidStateError("Phiếu trả đã ở trạng thái hủy");
  }

  return prisma.$transaction(async (tx) => {
    const cancelled = await tx.supplierReturn.update({
      where: { id: supplierReturn.id },
      data: {
        status: "CANCELLED",
        cancelledAt: new Date(),
        cancelledById: ctx.userId,
        cancellationReason: reason.trim(),
      },
    });

    await tx.itemMovement.updateMany({
      where: {
        sourceDocumentType: "SupplierReturn",
        sourceDocumentId: supplierReturn.id,
        status: "CONFIRMED",
      },
      data: { status: "CANCELLED", cancelledAt: new Date() },
    });

    // Flip returned serials back to IN_STOCK.
    for (const item of supplierReturn.items) {
      const serials = parseSerialsFromNotes(item.notes);
      if (serials.length > 0) {
        const rows = await tx.serialNumber.findMany({
          where: {
            tenderItemId: item.tenderItemId,
            serial: { in: serials },
            status: "RETURNED_TO_SUPPLIER",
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
            fromStatus: "RETURNED_TO_SUPPLIER" as const,
            toStatus: "IN_STOCK" as const,
            createdById: ctx.userId,
          })),
        });
      }
    }

    await writeAuditLog(tx, ctx, {
      action: "inventory.return_cancel",
      entityType: "SupplierReturn",
      entityId: supplierReturn.id,
      before: { status: supplierReturn.status },
      after: { status: "CANCELLED", reason: reason.trim() },
    });

    return cancelled;
  });
}
