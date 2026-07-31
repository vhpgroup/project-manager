import { prisma } from "@/lib/db";
import type { Decimal } from "@/lib/decimal";
import { d, roundMoney, ZERO } from "@/lib/decimal";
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
import { getEffectiveItemValues } from "@/modules/contracts/effective";
import {
  acceptanceAdjustmentSchema,
  acceptanceItemSchema,
  acceptanceRecordSchema,
  type AcceptanceAdjustmentInput,
  type AcceptanceItemInput,
  type AcceptanceRecordInput,
} from "./validation";

/**
 * Acceptances (nghiệm thu): the legal sign-off of quantities — fully
 * INDEPENDENT from deliveries. Delivered goods are never auto-accepted.
 * Accepted aggregates = Σ AcceptanceItem (CONFIRMED records)
 *                     + Σ AcceptanceAdjustment.quantityDelta (CONFIRMED).
 */

// ---------- Records ----------

export async function listAcceptances(ctx: AuthContext, tenderId: string) {
  assertPermission(ctx, "acceptance.read");
  return prisma.acceptanceRecord.findMany({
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
      adjustments: {
        include: {
          tenderItem: { select: { id: true, itemCode: true, itemName: true } },
        },
        orderBy: { createdAt: "asc" },
      },
    },
  });
}

export async function getAcceptanceById(
  ctx: AuthContext,
  acceptanceRecordId: string,
) {
  assertPermission(ctx, "acceptance.read");
  const record = await prisma.acceptanceRecord.findFirst({
    where: { id: acceptanceRecordId, organizationId: ctx.organizationId },
    include: {
      tender: { select: { id: true, code: true, name: true } },
      items: {
        include: {
          tenderItem: {
            select: { id: true, itemCode: true, itemName: true, unit: true },
          },
        },
      },
      adjustments: {
        include: {
          tenderItem: { select: { id: true, itemCode: true, itemName: true } },
        },
        orderBy: { createdAt: "asc" },
      },
    },
  });
  if (!record) throw new NotFoundError("Biên bản nghiệm thu", acceptanceRecordId);
  return record;
}

export async function createAcceptance(
  ctx: AuthContext,
  tenderId: string,
  input: AcceptanceRecordInput,
) {
  assertPermission(ctx, "acceptance.write");
  const data = acceptanceRecordSchema.parse(input);

  const tender = await prisma.tender.findFirst({
    where: { id: tenderId, organizationId: ctx.organizationId },
    select: { id: true, code: true },
  });
  if (!tender) throw new NotFoundError("Gói thầu", tenderId);

  const acceptanceDate = parseDateInput(data.acceptanceDate);
  if (!acceptanceDate) throw new ValidationError("Ngày nghiệm thu không hợp lệ");

  const providedAcceptanceNumber = data.acceptanceNumber?.trim() || null;

  if (providedAcceptanceNumber) {
    const duplicate = await prisma.acceptanceRecord.findUnique({
      where: {
        organizationId_acceptanceNumber: {
          organizationId: ctx.organizationId,
          acceptanceNumber: providedAcceptanceNumber,
        },
      },
      select: { id: true },
    });
    if (duplicate) {
      throw new ConflictError(`Số biên bản "${providedAcceptanceNumber}" đã tồn tại`);
    }
  }

  return prisma.$transaction(async (tx) => {
    const acceptanceNumber =
      providedAcceptanceNumber ??
      (await nextDocumentNumber(tx, ctx.organizationId, "AC", (start, end) =>
        tx.acceptanceRecord.count({
          where: {
            organizationId: ctx.organizationId,
            createdAt: { gte: start, lt: end },
          },
        }),
      ));

    const record = await tx.acceptanceRecord.create({
      data: {
        organizationId: ctx.organizationId,
        tenderId: tender.id,
        acceptanceNumber,
        acceptanceDate,
        description: emptyToNull(data.description),
        participants: emptyToNull(data.participants),
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "acceptance.create",
      entityType: "AcceptanceRecord",
      entityId: record.id,
      after: { tenderCode: tender.code, acceptanceNumber },
    });
    return record;
  });
}

/**
 * Add a line to a DRAFT record. Price defaults to the CURRENT effective
 * contract price (original + confirmed amendments); the record may override.
 */
export async function addAcceptanceItem(
  ctx: AuthContext,
  acceptanceRecordId: string,
  input: AcceptanceItemInput,
) {
  assertPermission(ctx, "acceptance.write");
  const data = acceptanceItemSchema.parse(input);

  const record = await prisma.acceptanceRecord.findFirst({
    where: { id: acceptanceRecordId, organizationId: ctx.organizationId },
    select: { id: true, status: true, tenderId: true },
  });
  if (!record) throw new NotFoundError("Biên bản nghiệm thu", acceptanceRecordId);
  if (record.status !== "DRAFT") {
    throw new InvalidStateError("Biên bản đã xác nhận/hủy không thể sửa");
  }

  const tenderItem = await prisma.tenderItem.findFirst({
    where: {
      id: data.tenderItemId,
      tenderId: record.tenderId,
      organizationId: ctx.organizationId,
    },
    select: { id: true, itemCode: true },
  });
  if (!tenderItem) throw new ValidationError("Hàng hóa không thuộc gói thầu này");

  const effectiveMap = await getEffectiveItemValues(ctx, record.tenderId);
  const effective = effectiveMap.get(tenderItem.id);
  if (!effective) throw new ValidationError("Không xác định được giá hiệu lực");

  const unitPrice =
    data.unitPriceExcludingTax ?? effective.unitPriceExcludingTax;

  return prisma.$transaction(async (tx) => {
    const item = await tx.acceptanceItem.create({
      data: {
        organizationId: ctx.organizationId,
        acceptanceRecordId: record.id,
        tenderItemId: tenderItem.id,
        quantity: data.quantity,
        unitPriceExcludingTax: unitPrice,
        taxRate: effective.taxRate,
        notes: emptyToNull(data.notes),
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "acceptance.item_add",
      entityType: "AcceptanceItem",
      entityId: item.id,
      after: {
        acceptanceRecordId: record.id,
        tenderItemCode: tenderItem.itemCode,
        quantity: data.quantity,
        unitPriceExcludingTax: unitPrice,
      },
    });
    return item;
  });
}

export async function deleteAcceptanceItem(
  ctx: AuthContext,
  acceptanceItemId: string,
) {
  assertPermission(ctx, "acceptance.write");
  const item = await prisma.acceptanceItem.findFirst({
    where: { id: acceptanceItemId, organizationId: ctx.organizationId },
    include: { acceptanceRecord: { select: { id: true, status: true } } },
  });
  if (!item) throw new NotFoundError("Dòng nghiệm thu", acceptanceItemId);
  if (item.acceptanceRecord.status !== "DRAFT") {
    throw new InvalidStateError("Biên bản đã xác nhận/hủy không thể sửa");
  }

  await prisma.$transaction(async (tx) => {
    await tx.acceptanceItem.delete({ where: { id: item.id } });
    await writeAuditLog(tx, ctx, {
      action: "acceptance.item_delete",
      entityType: "AcceptanceItem",
      entityId: item.id,
      before: {
        acceptanceRecordId: item.acceptanceRecord.id,
        tenderItemId: item.tenderItemId,
        quantity: item.quantity,
      },
    });
  });
}

export async function confirmAcceptance(
  ctx: AuthContext,
  acceptanceRecordId: string,
) {
  assertPermission(ctx, "acceptance.confirm");

  const record = await prisma.acceptanceRecord.findFirst({
    where: { id: acceptanceRecordId, organizationId: ctx.organizationId },
    include: {
      items: {
        include: { tenderItem: { select: { itemCode: true } } },
      },
    },
  });
  if (!record) throw new NotFoundError("Biên bản nghiệm thu", acceptanceRecordId);
  if (record.status !== "DRAFT") {
    throw new InvalidStateError("Chỉ biên bản ở trạng thái nháp mới xác nhận được");
  }
  if (record.items.length === 0) {
    throw new ValidationError("Biên bản chưa có dòng nào");
  }

  return prisma.$transaction(async (tx) => {
    const confirmed = await tx.acceptanceRecord.update({
      where: { id: record.id },
      data: {
        status: "CONFIRMED",
        confirmedAt: new Date(),
        confirmedById: ctx.userId,
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "acceptance.confirm",
      entityType: "AcceptanceRecord",
      entityId: record.id,
      before: { status: "DRAFT" },
      after: {
        status: "CONFIRMED",
        lines: record.items.map((item) => ({
          tenderItemCode: item.tenderItem.itemCode,
          quantity: item.quantity,
        })),
      },
    });
    return confirmed;
  });
}

export async function cancelAcceptance(
  ctx: AuthContext,
  acceptanceRecordId: string,
  reason: string,
) {
  assertPermission(ctx, "acceptance.confirm");
  if (!reason.trim()) throw new ValidationError("Vui lòng nhập lý do hủy");

  const record = await prisma.acceptanceRecord.findFirst({
    where: { id: acceptanceRecordId, organizationId: ctx.organizationId },
    include: {
      adjustments: { where: { status: "CONFIRMED" }, select: { id: true } },
    },
  });
  if (!record) throw new NotFoundError("Biên bản nghiệm thu", acceptanceRecordId);
  if (record.status === "CANCELLED") {
    throw new InvalidStateError("Biên bản đã ở trạng thái hủy");
  }
  if (record.adjustments.length > 0) {
    throw new InvalidStateError(
      "Biên bản còn điều chỉnh đã xác nhận — hủy các điều chỉnh trước",
    );
  }

  return prisma.$transaction(async (tx) => {
    const cancelled = await tx.acceptanceRecord.update({
      where: { id: record.id },
      data: {
        status: "CANCELLED",
        cancelledAt: new Date(),
        cancelledById: ctx.userId,
        cancellationReason: reason.trim(),
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "acceptance.cancel",
      entityType: "AcceptanceRecord",
      entityId: record.id,
      before: { status: record.status },
      after: { status: "CANCELLED", reason: reason.trim() },
    });
    return cancelled;
  });
}

// ---------- Adjustments (điều chỉnh nghiệm thu) ----------

export async function createAdjustment(
  ctx: AuthContext,
  acceptanceRecordId: string,
  input: AcceptanceAdjustmentInput,
) {
  assertPermission(ctx, "acceptance.write");
  const data = acceptanceAdjustmentSchema.parse(input);

  const record = await prisma.acceptanceRecord.findFirst({
    where: { id: acceptanceRecordId, organizationId: ctx.organizationId },
    select: { id: true, status: true, tenderId: true, acceptanceNumber: true },
  });
  if (!record) throw new NotFoundError("Biên bản nghiệm thu", acceptanceRecordId);
  if (record.status !== "CONFIRMED") {
    throw new InvalidStateError(
      "Chỉ điều chỉnh được biên bản đã xác nhận (biên bản nháp thì sửa trực tiếp)",
    );
  }

  const tenderItem = await prisma.tenderItem.findFirst({
    where: {
      id: data.tenderItemId,
      tenderId: record.tenderId,
      organizationId: ctx.organizationId,
    },
    select: { id: true, itemCode: true },
  });
  if (!tenderItem) throw new ValidationError("Hàng hóa không thuộc gói thầu này");

  const adjustmentDate = parseDateInput(data.adjustmentDate);
  if (!adjustmentDate) throw new ValidationError("Ngày điều chỉnh không hợp lệ");

  const providedAdjustmentNumber = data.adjustmentNumber?.trim() || null;

  if (providedAdjustmentNumber) {
    const duplicate = await prisma.acceptanceAdjustment.findUnique({
      where: {
        organizationId_adjustmentNumber: {
          organizationId: ctx.organizationId,
          adjustmentNumber: providedAdjustmentNumber,
        },
      },
      select: { id: true },
    });
    if (duplicate) {
      throw new ConflictError(`Số điều chỉnh "${providedAdjustmentNumber}" đã tồn tại`);
    }
  }

  return prisma.$transaction(async (tx) => {
    const adjustmentNumber =
      providedAdjustmentNumber ??
      (await nextDocumentNumber(tx, ctx.organizationId, "AA", (start, end) =>
        tx.acceptanceAdjustment.count({
          where: {
            organizationId: ctx.organizationId,
            createdAt: { gte: start, lt: end },
          },
        }),
      ));

    const adjustment = await tx.acceptanceAdjustment.create({
      data: {
        organizationId: ctx.organizationId,
        acceptanceRecordId: record.id,
        tenderItemId: tenderItem.id,
        adjustmentNumber,
        adjustmentDate,
        quantityDelta: data.quantityDelta,
        reason: emptyToNull(data.reason),
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "acceptance.adjustment_create",
      entityType: "AcceptanceAdjustment",
      entityId: adjustment.id,
      after: {
        acceptanceNumber: record.acceptanceNumber,
        tenderItemCode: tenderItem.itemCode,
        quantityDelta: data.quantityDelta,
      },
    });
    return adjustment;
  });
}

export async function confirmAdjustment(
  ctx: AuthContext,
  adjustmentId: string,
) {
  assertPermission(ctx, "acceptance.confirm");

  const adjustment = await prisma.acceptanceAdjustment.findFirst({
    where: { id: adjustmentId, organizationId: ctx.organizationId },
    include: { tenderItem: { select: { itemCode: true } } },
  });
  if (!adjustment) throw new NotFoundError("Điều chỉnh nghiệm thu", adjustmentId);
  if (adjustment.status !== "DRAFT") {
    throw new InvalidStateError("Chỉ điều chỉnh ở trạng thái nháp mới xác nhận được");
  }

  // Guard: accepted quantity for the item must not go negative.
  const accepted = await acceptedQuantityForItem(
    ctx.organizationId,
    adjustment.tenderItemId,
  );
  if (accepted.plus(d(adjustment.quantityDelta)).isNegative()) {
    throw new ValidationError(
      `Điều chỉnh làm số nghiệm thu của "${adjustment.tenderItem.itemCode}" âm (hiện tại ${accepted.toString()})`,
    );
  }

  return prisma.$transaction(async (tx) => {
    const confirmed = await tx.acceptanceAdjustment.update({
      where: { id: adjustment.id },
      data: {
        status: "CONFIRMED",
        confirmedAt: new Date(),
        confirmedById: ctx.userId,
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "acceptance.adjustment_confirm",
      entityType: "AcceptanceAdjustment",
      entityId: adjustment.id,
      before: { status: "DRAFT" },
      after: { status: "CONFIRMED", quantityDelta: adjustment.quantityDelta },
    });
    return confirmed;
  });
}

export async function cancelAdjustment(
  ctx: AuthContext,
  adjustmentId: string,
  reason: string,
) {
  assertPermission(ctx, "acceptance.confirm");
  if (!reason.trim()) throw new ValidationError("Vui lòng nhập lý do hủy");

  const adjustment = await prisma.acceptanceAdjustment.findFirst({
    where: { id: adjustmentId, organizationId: ctx.organizationId },
    select: { id: true, status: true },
  });
  if (!adjustment) throw new NotFoundError("Điều chỉnh nghiệm thu", adjustmentId);
  if (adjustment.status === "CANCELLED") {
    throw new InvalidStateError("Điều chỉnh đã ở trạng thái hủy");
  }

  return prisma.$transaction(async (tx) => {
    const cancelled = await tx.acceptanceAdjustment.update({
      where: { id: adjustment.id },
      data: {
        status: "CANCELLED",
        cancelledAt: new Date(),
        cancelledById: ctx.userId,
        cancellationReason: reason.trim(),
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "acceptance.adjustment_cancel",
      entityType: "AcceptanceAdjustment",
      entityId: adjustment.id,
      before: { status: adjustment.status },
      after: { status: "CANCELLED", reason: reason.trim() },
    });
    return cancelled;
  });
}

// ---------- Aggregates ----------

export interface AcceptedAggregate {
  quantity: Decimal;
  valueExcludingTax: Decimal; // Σ round(qty × price) per line + adjustments valued at line price? adjustments carry qty only — valued at the item's latest accepted price
}

/**
 * Accepted quantity and value per tender item (CONFIRMED records ±
 * CONFIRMED adjustment deltas). Adjustment deltas are valued at the
 * quantity-weighted average accepted price of the item's confirmed lines.
 */
export async function acceptedByTenderItem(
  organizationId: string,
  tenderId: string,
): Promise<Map<string, AcceptedAggregate>> {
  const [items, adjustments] = await Promise.all([
    prisma.acceptanceItem.findMany({
      where: {
        organizationId,
        acceptanceRecord: { tenderId, status: "CONFIRMED" },
      },
      select: {
        tenderItemId: true,
        quantity: true,
        unitPriceExcludingTax: true,
      },
    }),
    prisma.acceptanceAdjustment.findMany({
      where: {
        organizationId,
        status: "CONFIRMED",
        acceptanceRecord: { tenderId },
      },
      select: { tenderItemId: true, quantityDelta: true },
    }),
  ]);

  const result = new Map<string, AcceptedAggregate>();
  for (const item of items) {
    const current = result.get(item.tenderItemId) ?? {
      quantity: ZERO,
      valueExcludingTax: ZERO,
    };
    const qty = d(item.quantity);
    result.set(item.tenderItemId, {
      quantity: current.quantity.plus(qty),
      valueExcludingTax: current.valueExcludingTax.plus(
        roundMoney(qty.times(d(item.unitPriceExcludingTax))),
      ),
    });
  }

  for (const adjustment of adjustments) {
    const current = result.get(adjustment.tenderItemId) ?? {
      quantity: ZERO,
      valueExcludingTax: ZERO,
    };
    const delta = d(adjustment.quantityDelta);
    // average accepted price before this delta (0 when no accepted lines)
    const averagePrice = current.quantity.greaterThan(0)
      ? current.valueExcludingTax.dividedBy(current.quantity)
      : ZERO;
    result.set(adjustment.tenderItemId, {
      quantity: current.quantity.plus(delta),
      valueExcludingTax: roundMoney(
        current.valueExcludingTax.plus(delta.times(averagePrice)),
      ),
    });
  }

  return result;
}

async function acceptedQuantityForItem(
  organizationId: string,
  tenderItemId: string,
): Promise<Decimal> {
  const [items, adjustments] = await Promise.all([
    prisma.acceptanceItem.aggregate({
      where: {
        organizationId,
        tenderItemId,
        acceptanceRecord: { status: "CONFIRMED" },
      },
      _sum: { quantity: true },
    }),
    prisma.acceptanceAdjustment.aggregate({
      where: { organizationId, tenderItemId, status: "CONFIRMED" },
      _sum: { quantityDelta: true },
    }),
  ]);
  return d(items._sum.quantity ?? 0).plus(d(adjustments._sum.quantityDelta ?? 0));
}
