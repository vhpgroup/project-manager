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
  netDelivered,
  quantitySummaryForItem,
} from "@/modules/inventory/stock";
import {
  parseSerials,
  serializeSerials,
} from "@/modules/inventory/serial-payload";
import {
  customerReturnItemSchema,
  customerReturnSchema,
  type CustomerReturnInput,
  type CustomerReturnItemInput,
} from "./validation";

/**
 * Customer returns (khách trả lại) and recalls (thu hồi): delivered goods
 * come back into the tender's held stock. Confirming writes CUSTOMER_RETURN
 * or RECALL movements; serials flip DELIVERED → CUSTOMER_RETURNED/RECALLED.
 */

const SERIAL_TARGET = {
  RETURN: "CUSTOMER_RETURNED",
  RECALL: "RECALLED",
} as const;

const MOVEMENT_TYPE = {
  RETURN: "CUSTOMER_RETURN",
  RECALL: "RECALL",
} as const;

export async function listCustomerReturns(ctx: AuthContext, tenderId: string) {
  assertPermission(ctx, "delivery.read");
  return prisma.customerReturn.findMany({
    where: { tenderId, organizationId: ctx.organizationId },
    orderBy: { createdAt: "desc" },
    include: {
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

export async function getCustomerReturnById(
  ctx: AuthContext,
  customerReturnId: string,
) {
  assertPermission(ctx, "delivery.read");
  const customerReturn = await prisma.customerReturn.findFirst({
    where: { id: customerReturnId, organizationId: ctx.organizationId },
    include: {
      tender: { select: { id: true, code: true, name: true } },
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
  if (!customerReturn) throw new NotFoundError("Phiếu trả lại/thu hồi", customerReturnId);
  return customerReturn;
}

export async function createCustomerReturn(
  ctx: AuthContext,
  tenderId: string,
  input: CustomerReturnInput,
) {
  assertPermission(ctx, "delivery.write");
  const data = customerReturnSchema.parse(input);

  const tender = await prisma.tender.findFirst({
    where: { id: tenderId, organizationId: ctx.organizationId },
    select: { id: true, code: true },
  });
  if (!tender) throw new NotFoundError("Gói thầu", tenderId);

  const returnDate = parseDateInput(data.returnDate);
  if (!returnDate) throw new ValidationError("Ngày không hợp lệ");

  const providedReturnNumber = data.returnNumber?.trim() || null;

  if (providedReturnNumber) {
    const duplicate = await prisma.customerReturn.findUnique({
      where: {
        organizationId_returnNumber: {
          organizationId: ctx.organizationId,
          returnNumber: providedReturnNumber,
        },
      },
      select: { id: true },
    });
    if (duplicate) throw new ConflictError(`Số phiếu "${providedReturnNumber}" đã tồn tại`);
  }

  return prisma.$transaction(async (tx) => {
    const returnNumber =
      providedReturnNumber ??
      (await nextDocumentNumber(tx, ctx.organizationId, "CR", (start, end) =>
        tx.customerReturn.count({
          where: {
            organizationId: ctx.organizationId,
            createdAt: { gte: start, lt: end },
          },
        }),
      ));

    const customerReturn = await tx.customerReturn.create({
      data: {
        organizationId: ctx.organizationId,
        tenderId: tender.id,
        returnType: data.returnType,
        returnNumber,
        returnDate,
        reason: emptyToNull(data.reason),
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "delivery.customer_return_create",
      entityType: "CustomerReturn",
      entityId: customerReturn.id,
      after: {
        tenderCode: tender.code,
        returnNumber,
        returnType: data.returnType,
      },
    });
    return customerReturn;
  });
}

export async function addCustomerReturnItem(
  ctx: AuthContext,
  customerReturnId: string,
  input: CustomerReturnItemInput,
) {
  assertPermission(ctx, "delivery.write");
  const data = customerReturnItemSchema.parse(input);

  const customerReturn = await prisma.customerReturn.findFirst({
    where: { id: customerReturnId, organizationId: ctx.organizationId },
    select: { id: true, status: true, tenderId: true },
  });
  if (!customerReturn) throw new NotFoundError("Phiếu trả lại/thu hồi", customerReturnId);
  if (customerReturn.status !== "DRAFT") {
    throw new InvalidStateError("Phiếu đã xác nhận/hủy không thể sửa");
  }

  const tenderItem = await prisma.tenderItem.findFirst({
    where: {
      id: data.tenderItemId,
      tenderId: customerReturn.tenderId,
      organizationId: ctx.organizationId,
    },
    select: { id: true, itemCode: true, serialTrackingRequired: true },
  });
  if (!tenderItem) throw new ValidationError("Hàng hóa không thuộc gói thầu này");

  const serials = (data.serials ?? []).map((serial) => serial.trim()).filter(Boolean);
  if (tenderItem.serialTrackingRequired) {
    if (!d(data.quantity).isInteger()) {
      throw new ValidationError("Hàng theo dõi serial phải nhập số lượng nguyên");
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
      else if (row.status !== "DELIVERED")
        problems.push(`${serial} (${row.status} — phải là hàng đã giao)`);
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
    const item = await tx.customerReturnItem.create({
      data: {
        organizationId: ctx.organizationId,
        customerReturnId: customerReturn.id,
        tenderItemId: tenderItem.id,
        quantity: data.quantity,
        notes: serializeSerials(serials, data.notes),
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "delivery.customer_return_item_add",
      entityType: "CustomerReturnItem",
      entityId: item.id,
      after: {
        customerReturnId: customerReturn.id,
        tenderItemCode: tenderItem.itemCode,
        quantity: data.quantity,
        serialCount: serials.length,
      },
    });
    return item;
  });
}

export async function confirmCustomerReturn(
  ctx: AuthContext,
  customerReturnId: string,
) {
  assertPermission(ctx, "delivery.confirm");

  const customerReturn = await prisma.customerReturn.findFirst({
    where: { id: customerReturnId, organizationId: ctx.organizationId },
    include: {
      items: {
        include: {
          tenderItem: {
            select: { id: true, itemCode: true, tenderId: true },
          },
        },
      },
    },
  });
  if (!customerReturn) throw new NotFoundError("Phiếu trả lại/thu hồi", customerReturnId);
  if (customerReturn.status !== "DRAFT") {
    throw new InvalidStateError("Chỉ phiếu ở trạng thái nháp mới xác nhận được");
  }
  if (customerReturn.items.length === 0) {
    throw new ValidationError("Phiếu chưa có dòng nào");
  }

  // Guard: cannot take back more than net delivered.
  const byItem = new Map<string, ReturnType<typeof d>>();
  for (const item of customerReturn.items) {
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
    const available = netDelivered(summary);
    if (returning.greaterThan(available)) {
      const item = customerReturn.items.find(
        (row) => row.tenderItemId === tenderItemId,
      );
      throw new ValidationError(
        `Trả lại/thu hồi vượt số đã giao: hàng "${item?.tenderItem.itemCode}" đã giao ròng ${available.toString()} nhưng nhập ${returning.toString()}`,
      );
    }
  }

  const movementType = MOVEMENT_TYPE[customerReturn.returnType];
  const serialTarget = SERIAL_TARGET[customerReturn.returnType];

  return prisma.$transaction(async (tx) => {
    const confirmed = await tx.customerReturn.update({
      where: { id: customerReturn.id },
      data: {
        status: "CONFIRMED",
        confirmedAt: new Date(),
        confirmedById: ctx.userId,
      },
    });

    for (const item of customerReturn.items) {
      const movement = await tx.itemMovement.create({
        data: {
          organizationId: ctx.organizationId,
          tenderId: item.tenderItem.tenderId,
          tenderItemId: item.tenderItemId,
          movementType,
          quantity: item.quantity,
          transactionDate: customerReturn.returnDate,
          sourceDocumentType: "CustomerReturn",
          sourceDocumentId: customerReturn.id,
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
              (row) => row.serial === serial && row.status === "DELIVERED",
            ),
        );
        if (invalid.length > 0) {
          throw new ValidationError(
            `Serial không còn ở trạng thái đã giao: ${invalid.join(", ")}`,
          );
        }
        await tx.serialNumber.updateMany({
          where: { id: { in: serialRows.map((row) => row.id) } },
          data: { status: serialTarget },
        });
        await tx.serialMovement.createMany({
          data: serialRows.map((row) => ({
            organizationId: ctx.organizationId,
            serialNumberId: row.id,
            itemMovementId: movement.id,
            fromStatus: "DELIVERED" as const,
            toStatus: serialTarget,
            createdById: ctx.userId,
          })),
        });
      }
    }

    await writeAuditLog(tx, ctx, {
      action: "delivery.customer_return_confirm",
      entityType: "CustomerReturn",
      entityId: customerReturn.id,
      before: { status: "DRAFT" },
      after: {
        status: "CONFIRMED",
        returnType: customerReturn.returnType,
        lines: customerReturn.items.map((item) => ({
          tenderItemCode: item.tenderItem.itemCode,
          quantity: item.quantity,
        })),
      },
    });

    return confirmed;
  });
}

export async function cancelCustomerReturn(
  ctx: AuthContext,
  customerReturnId: string,
  reason: string,
) {
  assertPermission(ctx, "delivery.confirm");
  if (!reason.trim()) throw new ValidationError("Vui lòng nhập lý do hủy");

  const customerReturn = await prisma.customerReturn.findFirst({
    where: { id: customerReturnId, organizationId: ctx.organizationId },
    include: { items: true },
  });
  if (!customerReturn) throw new NotFoundError("Phiếu trả lại/thu hồi", customerReturnId);
  if (customerReturn.status === "CANCELLED") {
    throw new InvalidStateError("Phiếu đã ở trạng thái hủy");
  }

  const serialTarget = SERIAL_TARGET[customerReturn.returnType];

  return prisma.$transaction(async (tx) => {
    const cancelled = await tx.customerReturn.update({
      where: { id: customerReturn.id },
      data: {
        status: "CANCELLED",
        cancelledAt: new Date(),
        cancelledById: ctx.userId,
        cancellationReason: reason.trim(),
      },
    });

    await tx.itemMovement.updateMany({
      where: {
        sourceDocumentType: "CustomerReturn",
        sourceDocumentId: customerReturn.id,
        status: "CONFIRMED",
      },
      data: { status: "CANCELLED", cancelledAt: new Date() },
    });

    for (const item of customerReturn.items) {
      const serials = parseSerials(item.notes);
      if (serials.length > 0) {
        const rows = await tx.serialNumber.findMany({
          where: {
            tenderItemId: item.tenderItemId,
            serial: { in: serials },
            status: serialTarget,
          },
          select: { id: true },
        });
        await tx.serialNumber.updateMany({
          where: { id: { in: rows.map((row) => row.id) } },
          data: { status: "DELIVERED" },
        });
        await tx.serialMovement.createMany({
          data: rows.map((row) => ({
            organizationId: ctx.organizationId,
            serialNumberId: row.id,
            fromStatus: serialTarget,
            toStatus: "DELIVERED" as const,
            createdById: ctx.userId,
          })),
        });
      }
    }

    await writeAuditLog(tx, ctx, {
      action: "delivery.customer_return_cancel",
      entityType: "CustomerReturn",
      entityId: customerReturn.id,
      before: { status: customerReturn.status },
      after: { status: "CANCELLED", reason: reason.trim() },
    });

    return cancelled;
  });
}
