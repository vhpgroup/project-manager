import { prisma } from "@/lib/db";
import type { Decimal } from "@/lib/decimal";
import { d, ZERO } from "@/lib/decimal";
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
import {
  purchasePlanItemSchema,
  purchasePlanSchema,
  type PurchasePlanInput,
  type PurchasePlanItemInput,
} from "./validation";

/**
 * Purchase plans: the planned-cost baseline per tender item. Planned cost
 * aggregates only count CONFIRMED plans.
 */

export async function listPlans(ctx: AuthContext, tenderId: string) {
  assertPermission(ctx, "purchasing.read");
  return prisma.purchasePlan.findMany({
    where: { tenderId, organizationId: ctx.organizationId },
    orderBy: { createdAt: "asc" },
    include: {
      items: {
        include: {
          tenderItem: { select: { id: true, itemCode: true, itemName: true, unit: true } },
          supplier: { select: { id: true, name: true } },
        },
      },
    },
  });
}

export async function createPlan(
  ctx: AuthContext,
  tenderId: string,
  input: PurchasePlanInput,
) {
  assertPermission(ctx, "purchasing.write");
  const data = purchasePlanSchema.parse(input);

  const tender = await prisma.tender.findFirst({
    where: { id: tenderId, organizationId: ctx.organizationId },
    select: { id: true },
  });
  if (!tender) throw new NotFoundError("Gói thầu", tenderId);

  const providedPlanNumber = data.planNumber?.trim() || null;

  if (providedPlanNumber) {
    const duplicate = await prisma.purchasePlan.findUnique({
      where: {
        organizationId_planNumber: {
          organizationId: ctx.organizationId,
          planNumber: providedPlanNumber,
        },
      },
      select: { id: true },
    });
    if (duplicate) throw new ConflictError(`Số kế hoạch "${providedPlanNumber}" đã tồn tại`);
  }

  return prisma.$transaction(async (tx) => {
    const planNumber =
      providedPlanNumber ??
      (await nextDocumentNumber(tx, ctx.organizationId, "PP", (start, end) =>
        tx.purchasePlan.count({
          where: {
            organizationId: ctx.organizationId,
            createdAt: { gte: start, lt: end },
          },
        }),
      ));

    const plan = await tx.purchasePlan.create({
      data: {
        organizationId: ctx.organizationId,
        tenderId: tender.id,
        planNumber,
        name: emptyToNull(data.name),
        notes: emptyToNull(data.notes),
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "purchasing.plan_create",
      entityType: "PurchasePlan",
      entityId: plan.id,
      after: { tenderId: tender.id, planNumber },
    });
    return plan;
  });
}

async function getDraftPlan(ctx: AuthContext, planId: string) {
  const plan = await prisma.purchasePlan.findFirst({
    where: { id: planId, organizationId: ctx.organizationId },
    include: { tender: { select: { id: true } } },
  });
  if (!plan) throw new NotFoundError("Kế hoạch mua", planId);
  if (plan.status !== "DRAFT") {
    throw new InvalidStateError(
      "Kế hoạch đã xác nhận/hủy không thể sửa. Tạo kế hoạch mới nếu cần thay đổi.",
    );
  }
  return plan;
}

export async function addPlanItem(
  ctx: AuthContext,
  planId: string,
  input: PurchasePlanItemInput,
) {
  assertPermission(ctx, "purchasing.write");
  const data = purchasePlanItemSchema.parse(input);
  const plan = await getDraftPlan(ctx, planId);

  const tenderItem = await prisma.tenderItem.findFirst({
    where: {
      id: data.tenderItemId,
      tenderId: plan.tenderId,
      organizationId: ctx.organizationId,
    },
    select: { id: true, itemCode: true },
  });
  if (!tenderItem) throw new ValidationError("Hàng hóa không thuộc gói thầu này");

  const supplierId = data.supplierId?.trim() || null;
  if (supplierId) {
    const supplier = await prisma.supplier.findFirst({
      where: { id: supplierId, organizationId: ctx.organizationId },
      select: { id: true },
    });
    if (!supplier) throw new ValidationError("Nhà cung cấp không hợp lệ");
  }

  return prisma.$transaction(async (tx) => {
    const item = await tx.purchasePlanItem.create({
      data: {
        organizationId: ctx.organizationId,
        purchasePlanId: plan.id,
        tenderItemId: tenderItem.id,
        supplierId,
        plannedQuantity: data.plannedQuantity,
        plannedUnitPriceExcludingTax: data.plannedUnitPriceExcludingTax,
        notes: emptyToNull(data.notes),
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "purchasing.plan_item_add",
      entityType: "PurchasePlanItem",
      entityId: item.id,
      after: {
        planId: plan.id,
        tenderItemCode: tenderItem.itemCode,
        plannedQuantity: data.plannedQuantity,
        plannedUnitPriceExcludingTax: data.plannedUnitPriceExcludingTax,
      },
    });
    return item;
  });
}

export async function deletePlanItem(ctx: AuthContext, planItemId: string) {
  assertPermission(ctx, "purchasing.write");
  const item = await prisma.purchasePlanItem.findFirst({
    where: { id: planItemId, organizationId: ctx.organizationId },
    include: { plan: { select: { id: true, status: true } } },
  });
  if (!item) throw new NotFoundError("Dòng kế hoạch", planItemId);
  if (item.plan.status !== "DRAFT") {
    throw new InvalidStateError("Kế hoạch đã xác nhận/hủy không thể sửa");
  }

  await prisma.$transaction(async (tx) => {
    await tx.purchasePlanItem.delete({ where: { id: item.id } });
    await writeAuditLog(tx, ctx, {
      action: "purchasing.plan_item_delete",
      entityType: "PurchasePlanItem",
      entityId: item.id,
      before: { planId: item.plan.id, tenderItemId: item.tenderItemId },
    });
  });
}

export async function confirmPlan(ctx: AuthContext, planId: string) {
  assertPermission(ctx, "purchasing.confirm");
  const plan = await prisma.purchasePlan.findFirst({
    where: { id: planId, organizationId: ctx.organizationId },
    include: { _count: { select: { items: true } } },
  });
  if (!plan) throw new NotFoundError("Kế hoạch mua", planId);
  if (plan.status !== "DRAFT") {
    throw new InvalidStateError("Chỉ kế hoạch ở trạng thái nháp mới xác nhận được");
  }
  if (plan._count.items === 0) {
    throw new ValidationError("Kế hoạch chưa có dòng nào");
  }

  return prisma.$transaction(async (tx) => {
    const confirmed = await tx.purchasePlan.update({
      where: { id: plan.id },
      data: {
        status: "CONFIRMED",
        confirmedAt: new Date(),
        confirmedById: ctx.userId,
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "purchasing.plan_confirm",
      entityType: "PurchasePlan",
      entityId: plan.id,
      before: { status: "DRAFT" },
      after: { status: "CONFIRMED" },
    });
    return confirmed;
  });
}

export async function cancelPlan(
  ctx: AuthContext,
  planId: string,
  reason: string,
) {
  assertPermission(ctx, "purchasing.confirm");
  if (!reason.trim()) throw new ValidationError("Vui lòng nhập lý do hủy");

  const plan = await prisma.purchasePlan.findFirst({
    where: { id: planId, organizationId: ctx.organizationId },
    select: { id: true, status: true },
  });
  if (!plan) throw new NotFoundError("Kế hoạch mua", planId);
  if (plan.status === "CANCELLED") {
    throw new InvalidStateError("Kế hoạch đã ở trạng thái hủy");
  }

  return prisma.$transaction(async (tx) => {
    const cancelled = await tx.purchasePlan.update({
      where: { id: plan.id },
      data: {
        status: "CANCELLED",
        cancelledAt: new Date(),
        cancelledById: ctx.userId,
        cancellationReason: reason.trim(),
      },
    });
    await writeAuditLog(tx, ctx, {
      action: "purchasing.plan_cancel",
      entityType: "PurchasePlan",
      entityId: plan.id,
      before: { status: plan.status },
      after: { status: "CANCELLED", reason: reason.trim() },
    });
    return cancelled;
  });
}

/** Planned purchase cost per tender item = Σ qty × price over CONFIRMED plans. */
export async function plannedCostByTenderItem(
  ctx: AuthContext,
  tenderId: string,
): Promise<Map<string, { quantity: Decimal; cost: Decimal }>> {
  assertPermission(ctx, "purchasing.read");
  const items = await prisma.purchasePlanItem.findMany({
    where: {
      organizationId: ctx.organizationId,
      plan: { tenderId, status: "CONFIRMED" },
    },
    select: {
      tenderItemId: true,
      plannedQuantity: true,
      plannedUnitPriceExcludingTax: true,
    },
  });

  const result = new Map<string, { quantity: Decimal; cost: Decimal }>();
  for (const item of items) {
    const current = result.get(item.tenderItemId) ?? {
      quantity: ZERO,
      cost: ZERO,
    };
    const qty = d(item.plannedQuantity);
    result.set(item.tenderItemId, {
      quantity: current.quantity.plus(qty),
      cost: current.cost.plus(
        qty.times(d(item.plannedUnitPriceExcludingTax)),
      ),
    });
  }
  return result;
}
